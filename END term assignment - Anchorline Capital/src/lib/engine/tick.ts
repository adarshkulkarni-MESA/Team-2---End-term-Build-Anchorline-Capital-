import { alpaca, alpacaConfigured } from "../alpaca";
import { q, one } from "../db";
import { audit } from "../audit";
import { analyzePending } from "../analyst/analyze";
import { ingestAll } from "../ingest";
import { pollInbox } from "../mail/inbox";
import { mailConfigured } from "../mail/smtp";
import { sendDailyReportIfDue } from "../report";
import { getRules } from "../rules";
import { ensureSeed } from "../seed";
import { etParts } from "../time";
import { runEntries } from "./entries";
import { runExits } from "./exits";
import { learnFromClosedTrades } from "./learn";
import { takeSnapshot } from "./snapshot";
import { syncTrades } from "./sync";

export type JobName = "tick" | "mail" | "ingest" | "trade" | "report" | "snapshot";

async function acquire(name: string, leaseSec: number): Promise<boolean> {
  const r = await q(
    `insert into job_state(name, last_started, lease_until, runs) values ($1, now(), now() + ($2 || ' seconds')::interval, 1)
     on conflict (name) do update set last_started = now(), lease_until = now() + ($2 || ' seconds')::interval, runs = job_state.runs + 1
       where job_state.lease_until is null or job_state.lease_until < now()
     returning name`, [name, String(leaseSec)]);
  return r.length > 0;
}
async function release(name: string, ok: boolean, error?: string, meta?: unknown) {
  await q(`update job_state set last_finished = now(), last_ok = $2, last_error = $3, lease_until = null,
           meta = case when $4::jsonb is null then meta else meta || jsonb_build_object('last', $4::jsonb) end where name = $1`,
    [name, ok, error ?? null, meta === undefined ? null : JSON.stringify(meta)]);
}

async function step<T>(label: string, out: Record<string, unknown>, fn: () => Promise<T>) {
  try { out[label] = await fn(); }
  catch (e: any) { out[label] = { error: String(e?.message ?? e) }; await audit("job", `${label} failed: ${e?.message}`, undefined, "error"); }
}

/** One scheduler pass. Every step is independent: a failure in one never blocks the rest. */
export async function runTick(job: JobName = "tick"): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { job, at: new Date().toISOString() };
  if (!(await acquire(`lease:${job}`, 240))) return { ...out, skipped: "another run is in progress" };
  let ok = true;
  try {
    await step("seed", out, () => ensureSeed());
    const rules = await getRules(true);
    const all = job === "tick";

    if (all || job === "mail") if (mailConfigured()) await step("mail", out, () => pollInbox()); else out.mail = { skipped: "mail not configured" };
    if (all || job === "ingest") {
      await step("ingest", out, () => ingestAll());
      await step("analyze", out, () => analyzePending(all ? 10 : 15));
    }
    if (all || job === "trade") {
      if (alpacaConfigured()) {
        let open = false;
        try { open = (await alpaca.clock()).is_open; } catch (e: any) { out.clock = { error: e.message }; }
        out.marketOpen = open;
        await step("sync", out, () => syncTrades());
        if (open || rules.halted) await step("exits", out, () => runExits());
        await step("sync2", out, () => syncTrades());
        await step("learn", out, () => learnFromClosedTrades());
        await step("entries", out, () => runEntries());
        await step("snapshot", out, () => takeSnapshot());
      } else out.trade = { skipped: "Alpaca keys not configured" };
    }
    if (all || job === "snapshot") await step("snapshot", out, () => takeSnapshot(job === "snapshot"));
    if (all || job === "report") if (mailConfigured()) await step("report", out, () => sendDailyReportIfDue()); else out.report = { skipped: "mail not configured" };
  } catch (e: any) {
    ok = false;
    out.error = String(e?.message ?? e);
    await audit("job", `Tick crashed: ${e?.message}`, undefined, "error");
  } finally {
    const failed = Object.entries(out).filter(([, v]) => v && typeof v === "object" && "error" in (v as any)).map(([k]) => k);
    await release(`lease:${job}`, ok && failed.length === 0, failed.length ? `failed: ${failed.join(", ")}` : undefined, { at: out.at, failed });
    await q(`insert into job_state(name, last_finished, last_ok) values ('heartbeat', now(), true) on conflict (name) do update set last_finished = now(), last_ok = true`);
  }
  return out;
}

export async function health() {
  const rows = await q<any>("select name, last_started, last_finished, last_ok, last_error, runs from job_state");
  const hb = rows.find((r) => r.name === "heartbeat");
  const ageSec = hb?.last_finished ? (Date.now() - new Date(hb.last_finished).getTime()) / 1000 : null;
  return { heartbeatAgeSec: ageSec, jobs: rows, etNow: etParts().date };
}
export { one };
