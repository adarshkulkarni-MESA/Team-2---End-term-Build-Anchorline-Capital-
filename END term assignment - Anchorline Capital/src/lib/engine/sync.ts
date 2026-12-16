import { alpaca, type AlpacaOrder } from "../alpaca";
import { q, num } from "../db";
import { audit } from "../audit";
import { getRules } from "../rules";
import { addTradingDays, etParts } from "../time";
import { spyAt } from "./snapshot";

const vwap = (orders: AlpacaOrder[]) => {
  let qty = 0, val = 0;
  for (const o of orders) { const fq = num(o.filled_qty), fp = num(o.filled_avg_price); qty += fq; val += fq * fp; }
  return qty ? { qty, price: val / qty } : null;
};

export async function recomputeDeadlines() {
  const rules = await getRules();
  const open = await q<any>("select id, entry_trading_date, deadline_date from trades where status = 'open' and entry_trading_date is not null");
  for (const t of open) {
    const dl = addTradingDays(String(t.entry_trading_date).slice(0, 10), rules.max_hold_days - 1);
    const capped = dl > rules.pilot_end ? rules.pilot_end : dl;
    if (String(t.deadline_date).slice(0, 10) !== capped) {
      await q("update trades set deadline_date = $2, updated_at = now() where id = $1", [t.id, capped]);
    }
  }
}

/** Reconcile our trade ledger with the Alpaca paper account (orders, fills, positions). */
export async function syncTrades(): Promise<{ opened: number; closed: number; cancelled: number }> {
  const rules = await getRules();
  let opened = 0, closed = 0, cancelled = 0;

  // 1) pending entries
  const pending = await q<any>("select * from trades where status = 'pending'");
  for (const t of pending) {
    if (!t.entry_order_id) continue;
    let o: AlpacaOrder;
    try { o = await alpaca.getOrder(t.entry_order_id); } catch (e: any) { await audit("sync", `Cannot read order ${t.entry_order_id}: ${e.message}`, undefined, "warn"); continue; }
    const fq = num(o.filled_qty);
    if (o.status === "filled" || (fq > 0 && ["canceled", "expired"].includes(o.status))) {
      const at = new Date(o.filled_at ?? Date.now());
      const d = etParts(at).date;
      const dl = addTradingDays(d, rules.max_hold_days - 1);
      const stop = o.legs?.find((l) => l.type === "stop" || l.type === "stop_limit");
      await q(
        `update trades set status='open', qty=$2, entry_price=$3, entry_at=$4, entry_trading_date=$5, deadline_date=$6, updated_at=now() where id=$1`,
        [t.id, fq, num(o.filled_avg_price), at.toISOString(), d, dl > rules.pilot_end ? rules.pilot_end : dl]);
      await audit("trade", `${t.symbol} entry filled: ${fq} @ $${num(o.filled_avg_price).toFixed(2)}`, { trade: t.id, order: o.id, stop: stop?.id });
      opened++;
    } else if (["canceled", "expired", "rejected", "done_for_day"].includes(o.status)) {
      await q("update trades set status='cancelled', exit_note=$2, updated_at=now() where id=$1", [t.id, `Entry order ${o.status} without a fill`]);
      await audit("trade", `${t.symbol} entry order ${o.status}; no position was opened`, { trade: t.id }, "warn");
      cancelled++;
    } else if (Date.now() - new Date(t.created_at).getTime() > 10 * 60_000) {
      try { await alpaca.cancelOrder(o.id); await audit("trade", `${t.symbol} entry unfilled after 10 minutes; order cancelled`, { trade: t.id }); } catch { /* may already be terminal */ }
    }
  }

  // 2) open trades whose position is gone -> closed
  const open = await q<any>("select * from trades where status = 'open'");
  if (open.length) {
    const positions = await alpaca.positions();
    const held = new Map(positions.map((p) => [p.symbol, p]));
    for (const t of open) {
      if (held.get(t.symbol)) continue;
      const after = new Date(new Date(t.entry_at).getTime() - 60_000).toISOString();
      const sells = (await alpaca.orders({ status: "closed", symbols: t.symbol, after, direction: "asc" }))
        .filter((o) => o.side === "sell" && num(o.filled_qty) > 0);
      const fill = vwap(sells);
      if (!fill) continue; // position vanished but no fill visible yet; try next tick
      const last = sells[sells.length - 1];
      const exitAt = new Date(last.filled_at ?? Date.now());
      let reason: string = t.exit_reason;
      if (!reason) reason = last.type === "stop" || last.type === "stop_limit" ? "stop_loss" : last.type === "limit" ? "take_profit" : "closed";
      const entry = num(t.entry_price);
      const pnl = (fill.price - entry) * num(t.qty);
      const pnlPct = entry ? ((fill.price - entry) / entry) * 100 : 0;
      const [s0, s1] = await Promise.all([spyAt(new Date(t.entry_at)), spyAt(exitAt)]);
      const spyRet = s0 && s1 ? ((s1 - s0) / s0) * 100 : null;
      const outcome = pnlPct > 0.25 ? "win" : pnlPct < -0.25 ? "loss" : "flat";
      await q(
        `update trades set status='closed', exit_price=$2, exit_at=$3, exit_order_id=$4, exit_reason=$5, pnl=$6, pnl_pct=$7, spy_return_pct=$8, outcome=$9, updated_at=now() where id=$1`,
        [t.id, fill.price, exitAt.toISOString(), last.id, reason, pnl, pnlPct, spyRet, outcome]);
      await audit("trade", `${t.symbol} closed (${reason.replace(/_/g, " ")}): ${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)} (${pnlPct.toFixed(2)}%)`, { trade: t.id, outcome });
      closed++;
    }
  }
  return { opened, closed, cancelled };
}
