import { alpaca, alpacaConfigured } from "./alpaca";
import { q, one, num } from "./db";
import { audit } from "./audit";
import { env } from "./env";
import { getRules, HARD } from "./rules";
import { etParts, hm, isWeekdayTradingDay, isoIst } from "./time";
import { sendMail } from "./mail/smtp";

const usd = (n: number, sign = false) => `${sign && n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number, sign = true) => `${sign && n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function portfolioNow() {
  if (!alpacaConfigured()) return null;
  const [a, p] = await Promise.all([alpaca.account(), alpaca.positions()]);
  return { account: a, positions: p, totalPl: a.equity - HARD.startEquity, totalPlPct: ((a.equity - HARD.startEquity) / HARD.startEquity) * 100 };
}

export async function statusSummaryText(): Promise<string> {
  const pf = await portfolioNow().catch(() => null);
  const open = await q<any>("select symbol, entry_price, deadline_date from trades where status='open' order by symbol");
  const closed = await one<any>("select count(*) c, coalesce(sum(pnl),0) pnl from trades where status='closed'");
  if (!pf) return "I cannot read the paper account right now (Alpaca is not reachable or not configured).";
  return `Portfolio value ${usd(pf.account.equity)} (${usd(pf.totalPl, true)} / ${pct(pf.totalPlPct)} since the $100,000 start), cash ${usd(pf.account.cash)}. ` +
    `${open.length} open position(s)${open.length ? ": " + open.map((t: any) => t.symbol).join(", ") : ""}. ${closed.c} completed trade(s), realised ${usd(num(closed.pnl), true)}.`;
}

export interface ReportData {
  tradingDate: string; since: Date;
  equity: number; cash: number; totalPl: number; totalPlPct: number; dayPl: number; spyPct: number | null;
  bought: any[]; closed: any[]; open: any[]; learning: any[]; ruleChanges: any[];
  counts: { items: number; analyzed: number; signals: number; executed: number; rejected: Record<string, number> };
  topNear: any | null; costToday: number; costYesterday: number; mailIssues: number;
}

export async function gatherReport(tradingDate: string): Promise<ReportData> {
  const prev = await one<{ sent_at: string }>("select sent_at from reports where status='sent' and trading_date < $1 order by trading_date desc limit 1", [tradingDate]);
  const since = prev ? new Date(prev.sent_at) : new Date(Date.now() - 24 * 3600_000);
  const sinceIso = since.toISOString();
  const pf = await portfolioNow().catch(() => null);
  const open = await q<any>("select t.*, s.name as source_name from trades t left join sources s on s.id=t.source_id where t.status='open' order by t.entry_at");
  const positions = new Map((pf?.positions ?? []).map((p) => [p.symbol, p]));
  for (const t of open) { const p = positions.get(t.symbol); t.current_price = p?.current_price ?? null; t.unrealized = p?.unrealized_pl ?? null; t.unrealized_pct = p ? p.unrealized_plpc * 100 : null; }
  const bought = await q<any>("select t.*, s.name as source_name from trades t left join sources s on s.id=t.source_id where t.status in ('open','closed','pending') and t.created_at > $1 order by t.created_at", [sinceIso]);
  const closed = await q<any>("select t.*, s.name as source_name from trades t left join sources s on s.id=t.source_id where t.status='closed' and t.exit_at > $1 order by t.exit_at", [sinceIso]);
  const learning = await q<any>("select h.*, s.name from source_trust_history h join sources s on s.id=h.source_id where h.at > $1 order by h.at", [sinceIso]);
  const ruleChanges = await q<any>("select * from rule_changes where effective_at > $1 order by effective_at", [sinceIso]);
  const items = Number((await one<any>("select count(*) c from news_items where fetched_at > $1", [sinceIso]))?.c ?? 0);
  const analyzed = Number((await one<any>("select count(*) c from news_items where analyzed_at > $1", [sinceIso]))?.c ?? 0);
  const sigs = await q<any>("select status, decision_code, score, symbol, decision_reason from signals where created_at > $1 order by score desc", [sinceIso]);
  const rejected: Record<string, number> = {};
  for (const s of sigs) if (s.status === "rejected" || s.status === "expired") rejected[s.decision_code ?? "OTHER"] = (rejected[s.decision_code ?? "OTHER"] ?? 0) + 1;
  const topNear = sigs.find((s: any) => s.status !== "executed") ?? null;
  const cost = await q<any>("select day, coalesce(sum(usd),0) usd from cost_log where day >= (now() at time zone 'America/New_York')::date - 1 group by day order by day");
  const snap = await one<any>("select spy_price from portfolio_snapshots where spy_price is not null order by ts asc limit 1");
  const spyNow = pf ? (await alpaca.snapshots(["SPY"]).catch(() => ({} as any))).SPY?.price : null;
  const dayPl = pf ? pf.account.equity - pf.account.last_equity : 0;
  return {
    tradingDate, since, equity: pf?.account.equity ?? 0, cash: pf?.account.cash ?? 0, totalPl: pf?.totalPl ?? 0, totalPlPct: pf?.totalPlPct ?? 0, dayPl,
    spyPct: snap && spyNow ? ((spyNow - num(snap.spy_price)) / num(snap.spy_price)) * 100 : null,
    bought, closed, open, learning, ruleChanges,
    counts: { items, analyzed, signals: sigs.length, executed: sigs.filter((s: any) => s.status === "executed").length, rejected },
    topNear, costToday: num(cost.find((c: any) => String(c.day).slice(0, 10) === tradingDate)?.usd), costYesterday: num(cost[0]?.usd),
    mailIssues: Number((await one<any>("select count(*) c from emails where status='failed' and created_at > $1", [sinceIso]))?.c ?? 0),
  };
}

export function renderReport(d: ReportData, quietReason: string): { subject: string; text: string; html: string } {
  const quiet = d.bought.length === 0 && d.closed.length === 0;
  const subject = `Anchorline pilot · ${d.tradingDate} · ${usd(d.equity)} (${pct(d.totalPlPct)})${quiet ? " · no trades" : ` · ${d.bought.length} bought, ${d.closed.length} sold`}`;
  const t: string[] = [];
  t.push(`Anchorline Capital — pre-market pilot report for ${d.tradingDate}`);
  t.push(`Portfolio ${usd(d.equity)} | cash ${usd(d.cash)} | day ${usd(d.dayPl, true)} | since start ${usd(d.totalPl, true)} (${pct(d.totalPlPct)})${d.spyPct != null ? ` | SPY over the same period ${pct(d.spyPct)}` : ""}`);
  t.push("");
  t.push(`WHAT I BOUGHT (${d.bought.length})`);
  if (!d.bought.length) t.push("  Nothing.");
  for (const b of d.bought) t.push(`  • BUY ${num(b.qty)} ${b.symbol}${b.entry_price ? ` @ ${usd(num(b.entry_price))}` : " (order working)"}\n    Why: ${String(b.explanation).split("\n").slice(2, 3).join(" ").slice(0, 400)}\n    News: ${b.headline}\n    Link: ${b.news_url}`);
  t.push("");
  t.push(`WHAT I SOLD (${d.closed.length})`);
  if (!d.closed.length) t.push("  Nothing.");
  for (const c of d.closed) t.push(`  • SELL ${num(c.qty)} ${c.symbol} @ ${usd(num(c.exit_price))} — ${usd(num(c.pnl), true)} (${pct(num(c.pnl_pct))}), reason: ${String(c.exit_reason).replace(/_/g, " ")}. Bought ${String(c.entry_at).slice(0, 10)} on: ${c.headline}`);
  t.push("");
  t.push(`OPEN POSITIONS (${d.open.length})`);
  if (!d.open.length) t.push("  None — fully in cash.");
  for (const o of d.open) t.push(`  • ${o.symbol}: ${num(o.qty)} sh, entry ${usd(num(o.entry_price))}${o.current_price ? `, now ${usd(o.current_price)} (${pct(o.unrealized_pct)})` : ""}; must be sold by ${String(o.deadline_date).slice(0, 10)}`);
  t.push("");
  if (quiet) { t.push("WHY NOTHING WAS DONE"); t.push("  " + quietReason); t.push(""); }
  t.push("WHAT I LEARNED");
  if (!d.learning.length) t.push("  No trades closed, so source credibility is unchanged.");
  for (const l of d.learning) t.push(`  • ${l.name}: trust ${num(l.trust).toFixed(2)} (${num(l.delta) >= 0 ? "+" : ""}${num(l.delta).toFixed(3)}) — ${l.note}`);
  if (d.ruleChanges.length) { t.push(""); t.push("CHANGES TO THE PILOT CONDITIONS"); for (const r of d.ruleChanges) t.push(`  • ${r.status === "applied" ? "Applied" : "Refused"}: ${r.param} — ${r.reason ?? ""}`); }
  t.push("");
  t.push(`PIPELINE: ${d.counts.items} news items read, ${d.counts.analyzed} analysed, ${d.counts.signals} signals, ${d.counts.executed} traded. Model spend ${usd(d.costToday)} today (${usd(d.costYesterday)} previous day). Paper account only; nothing here is investment advice.`);
  const text = t.join("\n");

  const css = "font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;line-height:1.5";
  const row = (a: string, b: string) => `<tr><td style="padding:6px 10px;color:#64748b">${a}</td><td style="padding:6px 10px;font-weight:600;text-align:right">${b}</td></tr>`;
  const color = (n: number) => (n >= 0 ? "#047857" : "#b91c1c");
  const block = (title: string, inner: string) => `<h3 style="margin:22px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#475569">${title}</h3>${inner}`;
  const card = (inner: string) => `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin:8px 0;background:#fff">${inner}</div>`;
  const html = `<div style="${css};max-width:680px;margin:auto;padding:20px;background:#f8fafc">
  <div style="background:linear-gradient(135deg,#0b1020,#1e1b4b);color:#fff;border-radius:14px;padding:22px">
    <div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.7">Anchorline Capital · Pilot report · ${esc(d.tradingDate)}</div>
    <div style="font-size:30px;font-weight:700;margin-top:6px">${usd(d.equity)}</div>
    <div style="font-size:14px;color:${d.totalPl >= 0 ? "#6ee7b7" : "#fca5a5"}">${usd(d.totalPl, true)} (${pct(d.totalPlPct)}) since the $100,000 start${d.spyPct != null ? ` · SPY ${pct(d.spyPct)}` : ""}</div>
  </div>
  <table style="width:100%;border-collapse:collapse;margin-top:10px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">${row("Cash", usd(d.cash))}${row("Day P/L", `<span style="color:${color(d.dayPl)}">${usd(d.dayPl, true)}</span>`)}${row("Open positions", String(d.open.length))}${row("Model spend today", usd(d.costToday))}</table>
  ${block(`Bought (${d.bought.length})`, d.bought.length ? d.bought.map((b) => card(`<b>BUY ${num(b.qty)} ${esc(b.symbol)}</b>${b.entry_price ? ` @ ${usd(num(b.entry_price))}` : " (order working)"}<br><span style="color:#475569;font-size:13px">${esc(String(b.explanation).split("\n").slice(2, 3).join(" ").slice(0, 420))}</span><br><a href="${esc(b.news_url)}" style="font-size:13px">${esc(b.headline)}</a><br><span style="font-size:12px;color:#64748b">${esc(b.source_name ?? "")}</span>`)).join("") : `<p style="color:#64748b">Nothing.</p>`)}
  ${block(`Sold (${d.closed.length})`, d.closed.length ? d.closed.map((c) => card(`<b>SELL ${num(c.qty)} ${esc(c.symbol)}</b> @ ${usd(num(c.exit_price))} — <b style="color:${color(num(c.pnl))}">${usd(num(c.pnl), true)} (${pct(num(c.pnl_pct))})</b><br><span style="color:#475569;font-size:13px">Reason: ${esc(String(c.exit_reason).replace(/_/g, " "))}. Originally bought on: <a href="${esc(c.news_url)}">${esc(c.headline)}</a></span>`)).join("") : `<p style="color:#64748b">Nothing.</p>`)}
  ${block(`Open positions (${d.open.length})`, d.open.length ? d.open.map((o) => card(`<b>${esc(o.symbol)}</b> · ${num(o.qty)} sh · entry ${usd(num(o.entry_price))}${o.current_price ? ` · now ${usd(o.current_price)} (<span style="color:${color(num(o.unrealized_pct))}">${pct(num(o.unrealized_pct))}</span>)` : ""}<br><span style="font-size:12px;color:#64748b">Sell-by ${esc(String(o.deadline_date).slice(0, 10))}</span>`)).join("") : `<p style="color:#64748b">None — fully in cash.</p>`)}
  ${quiet ? block("Why nothing was done", `<p style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px 14px">${esc(quietReason)}</p>`) : ""}
  ${block("What the system learned", d.learning.length ? d.learning.map((l) => `<p style="margin:4px 0;font-size:14px"><b>${esc(l.name)}</b>: trust ${num(l.trust).toFixed(2)} (${num(l.delta) >= 0 ? "+" : ""}${num(l.delta).toFixed(3)}) — ${esc(l.note)}</p>`).join("") : `<p style="color:#64748b">No trades closed, so source credibility is unchanged.</p>`)}
  ${d.ruleChanges.length ? block("Changes to the pilot conditions", d.ruleChanges.map((r) => `<p style="margin:4px 0;font-size:14px">${r.status === "applied" ? "✓" : "✗"} ${esc(r.param)} — ${esc(r.reason ?? "")}</p>`).join("")) : ""}
  <p style="font-size:12px;color:#64748b;margin-top:22px">Pipeline: ${d.counts.items} items read · ${d.counts.analyzed} analysed · ${d.counts.signals} signals · ${d.counts.executed} traded. Paper-trading account only; nothing here is investment advice. <a href="${esc(env.appUrl)}/console">Open the console</a></p>
  </div>`;
  return { subject, text, html };
}

export async function quietReasonFor(d: ReportData): Promise<string> {
  const rules = await getRules();
  const c = d.counts;
  const top = Object.entries(c.rejected).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${v}× ${k.replace(/_/g, " ").toLowerCase()}`).join(", ");
  const parts = [`Since the last report I read ${c.items} news item(s) and analysed ${c.analyzed}; ${c.signals} produced a directional signal and none cleared every check.`];
  if (top) parts.push(`Signals stopped at: ${top}.`);
  if (d.topNear) parts.push(`Closest call: ${d.topNear.symbol} (score ${num(d.topNear.score).toFixed(2)} vs the ${rules.min_score.toFixed(2)} bar) — ${d.topNear.decision_reason ?? "still waiting for the market to open"}.`);
  if (c.items === 0) parts.push("No new qualifying news arrived, or a news source was unreachable (see the Sources panel).");
  if (!rules.entries_enabled || rules.halted) parts.push(`New entries are currently ${rules.halted ? "halted" : "switched off"} by the pilot conditions.`);
  parts.push("A trade without a good reason is worse than no trade, so the system stayed in cash.");
  return parts.join(" ");
}

/** Send today's report once. Safe to call every tick. */
export async function sendDailyReportIfDue(now = new Date(), force = false): Promise<{ sent: boolean; reason: string }> {
  const rules = await getRules();
  const et = etParts(now);
  if (!force) {
    if (!isWeekdayTradingDay(et.date)) return { sent: false, reason: "not a trading day" };
    if (et.date < rules.pilot_start || et.date > rules.pilot_end) return { sent: false, reason: "outside pilot window" };
    if (et.minutes < hm(rules.report_time_et)) return { sent: false, reason: "before report time" };
    if (et.minutes > hm("15:30")) return { sent: false, reason: "past the pre-market send window" };
  }
  const existing = await one<any>("select status from reports where trading_date = $1", [et.date]);
  if (existing?.status === "sent" && !force) return { sent: false, reason: "already sent" };
  if (!existing) await q("insert into reports(trading_date, status) values ($1,'pending') on conflict do nothing", [et.date]);
  const data = await gatherReport(et.date);
  const quietReason = await quietReasonFor(data);
  const r = renderReport(data, quietReason);
  try {
    await sendMail({ to: env.reportTo, subject: r.subject, text: r.text, html: r.html, kind: "report" });
    await q("update reports set status='sent', sent_at=now(), subject=$2, html=$3, text_body=$4, error=null where trading_date=$1", [et.date, r.subject, r.html, r.text]);
    await audit("report", `Daily report for ${et.date} sent to ${env.reportTo}`);
    return { sent: true, reason: "sent" };
  } catch (e: any) {
    await q("update reports set status='failed', subject=$2, html=$3, text_body=$4, error=$5 where trading_date=$1", [et.date, r.subject, r.html, r.text, String(e.message).slice(0, 300)]);
    await audit("report", `Daily report failed: ${e.message}`, undefined, "error");
    return { sent: false, reason: e.message };
  }
}
export { isoIst };
