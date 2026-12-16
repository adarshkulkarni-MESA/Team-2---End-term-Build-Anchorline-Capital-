import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { env } from "../env";
import { q, one } from "../db";
import { audit } from "../audit";
import { saveRules, getRules } from "../rules";
import { liquidateAll } from "../engine/exits";
import { mailConfigured, sendMail } from "./smtp";
import { applyChanges, parseIntentHeuristic, parseIntentLlm, type ChangeOutcome, type Intent } from "./command";
import { statusSummaryText } from "../report";

interface Fetched { uid: number; messageId: string; from: string; subject: string; text: string; date: Date; authDetail: string; authenticated: boolean; inReplyTo?: string; references?: string }

function authResult(headers: Map<string, any>): { ok: boolean; detail: string } {
  const raw = headers.get("authentication-results");
  const all = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((x: any) => (typeof x === "string" ? x : x?.value ?? JSON.stringify(x)));
  const detail = all.join(" | ").slice(0, 300);
  const joined = all.join(" ").toLowerCase();
  const ok = /dkim=pass/.test(joined) || /spf=pass/.test(joined) || /dmarc=pass/.test(joined);
  return { ok, detail: detail || "no Authentication-Results header" };
}

export async function pollInbox(): Promise<{ fetched: number; processed: number; error?: string }> {
  if (!mailConfigured()) return { fetched: 0, processed: 0, error: "mail not configured" };
  const client = new ImapFlow({ host: env.imapHost, port: 993, secure: true, auth: { user: env.mailUser!, pass: env.mailPass! }, logger: false, socketTimeout: 30_000 });
  const found: Fetched[] = [];
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const state = await one<{ meta: any }>("select meta from job_state where name = 'imap'");
      const lastUid: number = state?.meta?.lastUid ?? 0;
      const since = new Date(Date.now() - 3 * 86_400_000);
      const uids = (await client.search(lastUid ? { uid: `${lastUid + 1}:*` } : { since }, { uid: true })) || [];
      const fresh = (uids as number[]).filter((u) => u > lastUid).slice(-25);
      let maxUid = lastUid;
      for (const uid of fresh) {
        const msg = await client.fetchOne(String(uid), { source: true, uid: true }, { uid: true });
        if (!msg || !msg.source) continue;
        const parsed = await simpleParser(msg.source);
        const from = parsed.from?.value?.[0]?.address?.toLowerCase() ?? "";
        const auth = authResult(parsed.headers as any);
        found.push({
          uid, messageId: parsed.messageId ?? `uid-${uid}`, from, subject: parsed.subject ?? "(no subject)",
          text: (parsed.text ?? "").replace(/\r/g, "").split(/\nOn .* wrote:|\n>/)[0].trim().slice(0, 6000),
          date: parsed.date ?? new Date(), authDetail: auth.detail, authenticated: auth.ok,
          inReplyTo: parsed.messageId, references: [parsed.references].flat().filter(Boolean).join(" ") || undefined,
        });
        maxUid = Math.max(maxUid, uid);
      }
      await q(`insert into job_state(name, meta) values ('imap', $1::jsonb) on conflict (name) do update set meta = excluded.meta`, [JSON.stringify({ lastUid: maxUid })]);
    } finally { lock.release(); }
    await client.logout();
  } catch (e: any) {
    try { await client.logout(); } catch { /* ignore */ }
    return { fetched: found.length, processed: 0, error: e?.message ?? String(e) };
  }
  let processed = 0;
  for (const m of found) {
    try { if (await handleMessage(m)) processed++; } catch (e: any) { await audit("mail", `Failed to process email "${m.subject}": ${e.message}`, undefined, "error"); }
  }
  return { fetched: found.length, processed };
}

async function handleMessage(m: Fetched): Promise<boolean> {
  if (m.from === (env.mailUser ?? "").toLowerCase()) return false; // our own mail
  const dup = await one("select id from emails where direction = 'in' and message_id = $1", [m.messageId]);
  if (dup) return false;
  const senderOk = m.from === env.authorizedSender;
  const authorized = senderOk && (!env.strictEmailAuth || m.authenticated);
  const ins = await q<{ id: number }>(
    `insert into emails(direction, message_id, from_addr, to_addr, subject, body, received_at, authenticated, auth_detail, kind, status)
     values ('in',$1,$2,$3,$4,$5,$6,$7,$8,$9,'new') returning id`,
    [m.messageId, m.from, env.mailUser, m.subject, m.text, m.date.toISOString(), authorized, m.authDetail, authorized ? "pending" : "unauthorized"]);
  const emailId = ins[0].id;
  if (!authorized) {
    await q("update emails set status='ignored', error=$2 where id=$1", [emailId, senderOk ? "Sender matched but SPF/DKIM did not pass" : "Sender is not the authorized address"]);
    await audit("mail", `Ignored email from ${m.from}: ${senderOk ? "authentication failed" : "not the authorized sender"}`, { subject: m.subject }, "warn");
    return true;
  }

  let intent: Intent;
  let engine = "ai";
  try { intent = env.anthropicKey ? await parseIntentLlm(m.subject, m.text) : (engine = "offline", parseIntentHeuristic(m.subject, m.text)); }
  catch (e: any) { engine = "offline (AI unavailable)"; intent = parseIntentHeuristic(m.subject, m.text); await audit("mail", `AI email reader failed, used offline parser: ${e.message}`, undefined, "warn"); }

  // A plain STOP/PAUSE/RESUME is honoured even if the model said something else.
  const lines: string[] = [];
  let outcomes: ChangeOutcome[] = [];
  if (intent.intent === "command" && intent.command !== "none") {
    const r = await getRules(true);
    if (intent.command === "stop") {
      await saveRules({ ...r, halted: true, entries_enabled: false }, `email:${m.from}`);
      const n = await liquidateAll("Emailed STOP instruction from the investment head.");
      lines.push(`STOP received. Trading is halted and ${n} position(s) are being sold. Reply RESUME to start again.`);
    } else if (intent.command === "pause") {
      await saveRules({ ...r, entries_enabled: false }, `email:${m.from}`);
      lines.push("Paused: no new positions will be opened. Existing positions keep their exit plans. Reply RESUME to continue.");
    } else {
      await saveRules({ ...r, halted: false, entries_enabled: true }, `email:${m.from}`);
      lines.push("Resumed: new entries are allowed again under the current conditions.");
    }
    await q("insert into rule_changes(email_id, param, new_value, status, reason) values ($1,$2,$3::jsonb,'applied',$4)", [emailId, `command:${intent.command}`, JSON.stringify(intent.command), intent.summary]);
  } else if (intent.intent === "rule_change" && intent.changes.length) {
    outcomes = await applyChanges(intent.changes, emailId, `email:${m.from}`);
    for (const o of outcomes) lines.push(`${o.status === "applied" ? "✓ Applied" : "✗ Not applied"} — ${o.param}: ${JSON.stringify(o.old)} → ${JSON.stringify(o.next)}. ${o.reason}`);
  } else if (intent.intent === "question") {
    lines.push(await statusSummaryText());
  } else {
    await q("update emails set kind='noise', status='processed', parsed=$2::jsonb where id=$1", [emailId, JSON.stringify(intent)]);
    await audit("mail", `Email from authorized sender judged not actionable: "${m.subject}"`, intent);
    lines.push("Thanks — I read your message but found no instruction to change the pilot conditions, so nothing was changed. Send, for example, \"Reduce max position to 5%\", \"Avoid energy stocks\", or reply STOP / PAUSE / RESUME.");
  }
  await q("update emails set kind=$2, status='processed', parsed=$3::jsonb where id=$1", [emailId, intent.intent === "noise" ? "noise" : intent.intent === "command" ? "command" : intent.intent, JSON.stringify({ ...intent, engine, outcomes })]);
  await audit("mail", `Processed email "${m.subject}" as ${intent.intent}${outcomes.length ? ` (${outcomes.filter((o) => o.status === "applied").length}/${outcomes.length} applied)` : ""}`, { engine });

  const rules = await getRules(true);
  const body = [
    "Hello Karthik,", "", ...lines, "",
    "Current conditions: " +
      `max ${rules.max_position_pct}% per stock · cash reserve ${rules.min_cash_pct}% · hold ≤ ${rules.max_hold_days} trading days · ` +
      `${rules.entries_enabled ? "entries on" : "entries OFF"}${rules.halted ? " · HALTED" : ""}` +
      (rules.excluded_symbols.length ? ` · excluded: ${rules.excluded_symbols.join(", ")}` : "") +
      (rules.excluded_sectors.length ? ` · excluded sectors: ${rules.excluded_sectors.join(", ")}` : "") +
      (rules.allowed_sectors.length ? ` · only: ${rules.allowed_sectors.join(", ")}` : ""),
    "", "— Anchorline pilot system (paper trading only; nothing here is investment advice)",
  ].join("\n");
  try {
    await sendMail({ to: m.from, subject: m.subject.toLowerCase().startsWith("re:") ? m.subject : `Re: ${m.subject}`, text: body, inReplyTo: m.inReplyTo, references: m.references, kind: "ack" });
  } catch (e: any) { await audit("mail", `Could not send acknowledgement: ${e.message}`, undefined, "error"); }
  return true;
}
