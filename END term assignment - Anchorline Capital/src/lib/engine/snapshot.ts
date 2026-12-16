import { alpaca, alpacaConfigured } from "../alpaca";
import { q, one, num } from "../db";

export async function takeSnapshot(force = false) {
  if (!alpacaConfigured()) return null;
  if (!force) {
    const last = await one<{ ts: string }>("select ts from portfolio_snapshots order by ts desc limit 1");
    if (last && Date.now() - new Date(last.ts).getTime() < 4 * 60_000) return null;
  }
  const [acct, pos, spy] = await Promise.all([alpaca.account(), alpaca.positions(), alpaca.snapshots(["SPY"]).catch(() => ({} as any))]);
  const pv = pos.reduce((s, p) => s + p.market_value, 0);
  const row = {
    equity: acct.equity, cash: acct.cash, positions_value: pv, last_equity: acct.last_equity,
    spy: num((spy as any).SPY?.price) || null, open: pos.length,
  };
  await q(
    `insert into portfolio_snapshots(equity, cash, positions_value, last_equity, spy_price, open_positions) values ($1,$2,$3,$4,$5,$6)`,
    [row.equity, row.cash, row.positions_value, row.last_equity, row.spy, row.open]);
  return row;
}

/** SPY price nearest to a timestamp, taken from our own snapshots (for the benchmark-relative learning signal). */
export async function spyAt(ts: Date): Promise<number | null> {
  const r = await one<{ spy_price: string }>(
    "select spy_price from portfolio_snapshots where spy_price is not null order by abs(extract(epoch from (ts - $1::timestamptz))) asc limit 1", [ts.toISOString()]);
  return r ? num(r.spy_price) : null;
}
