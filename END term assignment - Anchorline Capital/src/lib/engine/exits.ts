import { alpaca, alpacaConfigured } from "../alpaca";
import { q, num } from "../db";
import { audit } from "../audit";
import { HARD, getRules } from "../rules";
import { etParts, hm } from "../time";
import { recomputeDeadlines } from "./sync";

async function closeOut(t: any, reason: string, note: string) {
  const open = await alpaca.orders({ status: "open", symbols: t.symbol });
  for (const o of open) { try { await alpaca.cancelOrder(o.id); } catch { /* already gone */ } }
  await new Promise((r) => setTimeout(r, 700)); // let the bracket legs release their shares
  const order = await alpaca.closePosition(t.symbol);
  await q("update trades set exit_reason=$2, exit_note=$3, exit_order_id=$4, updated_at=now() where id=$1", [t.id, reason, note, order.id]);
  await q("insert into order_log(trade_id, alpaca_order_id, action, request, response) values ($1,$2,'exit',$3::jsonb,$4::jsonb)",
    [t.id, order.id, JSON.stringify({ reason }), JSON.stringify({ status: order.status })]);
  await audit("trade", `Exit ${t.symbol}: ${note}`, { trade: t.id, reason });
}

/** Time limit, pilot end, rule changes, adverse news, cap breaches and kill-switch. Runs while the market is open. */
export async function runExits(): Promise<{ exited: number }> {
  if (!alpacaConfigured()) return { exited: 0 };
  await recomputeDeadlines();
  const rules = await getRules();
  const now = new Date();
  const et = etParts(now);
  const trades = await q<any>("select * from trades where status = 'open'");
  if (!trades.length) return { exited: 0 };
  const [positions, acct] = await Promise.all([alpaca.positions(), alpaca.account()]);
  const held = new Map(positions.map((p) => [p.symbol, p]));
  let exited = 0;

  for (const t of trades) {
    const pos = held.get(t.symbol);
    if (!pos) continue;
    if (t.exit_reason && t.exit_order_id) continue; // exit already in flight
    const deadline = String(t.deadline_date).slice(0, 10);
    let reason: string | null = null, note = "";
    const lateEnough = et.minutes >= hm("15:30");

    if (rules.halted) { reason = "halted"; note = "Kill-switch active: liquidating all positions."; }
    else if (et.date > deadline) { reason = "time_limit"; note = `Past the ${rules.max_hold_days}-trading-day limit (deadline ${deadline}); selling at the first opportunity.`; }
    else if (et.date === deadline && lateEnough) { reason = "time_limit"; note = `Reached the ${rules.max_hold_days}-trading-day limit (deadline ${deadline}); sold before the close.`; }
    else if (et.date >= rules.pilot_end && lateEnough) { reason = "pilot_end"; note = "Last day of the pilot window: flattening before the close."; }
    else if (rules.excluded_symbols.includes(t.symbol)) { reason = "rule_change"; note = `${t.symbol} was excluded by an emailed change to the pilot conditions.`; }
    else if (t.sector && rules.excluded_sectors.some((x: string) => t.sector.toLowerCase().includes(x.toLowerCase()))) { reason = "rule_change"; note = `Sector "${t.sector}" was excluded by an emailed change to the pilot conditions.`; }
    else if (rules.allowed_sectors.length && !(t.sector && rules.allowed_sectors.some((x: string) => t.sector.toLowerCase().includes(x.toLowerCase())))) { reason = "rule_change"; note = `Pilot conditions now limit trading to ${rules.allowed_sectors.join(", ")}; this position is outside them.`; }
    else if (pos.market_value / acct.equity > HARD.maxPositionPct / 100) { reason = "cap_breach"; note = `Position grew to ${(pos.market_value / acct.equity * 100).toFixed(1)}% of the portfolio (cap ${HARD.maxPositionPct}%).`; }
    else {
      const bad = await q<any>(
        `select s.id, s.score, s.confidence, n.title, n.url from signals s join news_items n on n.id = s.news_id
          where s.symbol = $1 and s.direction = 'bearish' and s.status = 'pending' and s.created_at > $2
            and s.confidence >= $3 and s.score >= $4 order by s.score desc limit 1`,
        [t.symbol, t.entry_at, rules.min_confidence, rules.min_score * 0.8]);
      if (bad[0]) {
        reason = "adverse_news";
        note = `Bearish news after entry: "${String(bad[0].title).slice(0, 110)}" (${bad[0].url}).`;
        await q("update signals set status='executed', decision_code='EXIT', decision_reason=$2, decided_at=now() where id=$1", [bad[0].id, `Triggered exit of ${t.symbol}`]);
      }
    }
    if (reason) {
      try { await closeOut(t, reason, note); exited++; }
      catch (e: any) { await audit("trade", `Exit of ${t.symbol} failed: ${e.message}`, { trade: t.id }, "error"); }
    }
  }
  return { exited };
}

/** Kill-switch: close everything immediately (also callable from the console or by emailed STOP). */
export async function liquidateAll(why: string): Promise<number> {
  if (!alpacaConfigured()) return 0;
  const trades = await q<any>("select * from trades where status in ('open','pending')");
  let n = 0;
  for (const t of trades) {
    try {
      if (t.status === "pending" && t.entry_order_id) { await alpaca.cancelOrder(t.entry_order_id).catch(() => {}); continue; }
      await closeOut(t, "halted", why); n++;
    } catch (e: any) { await audit("trade", `Liquidation of ${t.symbol} failed: ${e.message}`, undefined, "error"); }
  }
  return n;
}
