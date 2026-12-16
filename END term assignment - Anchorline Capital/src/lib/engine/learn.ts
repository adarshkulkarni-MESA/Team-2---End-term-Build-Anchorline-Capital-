import { q, num } from "../db";
import { audit } from "../audit";

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/**
 * After a trade closes, credit or debit the news source that triggered it.
 * Trust is the mean of a Beta(alpha, beta) posterior seeded from the source's prior, so a handful of results
 * moves a source a little and a long record moves it a lot. The outcome is measured against SPY when we have it,
 * so a source is not rewarded for a rising market.
 */
export async function learnFromClosedTrades(): Promise<number> {
  const rows = await q<any>("select * from trades where status = 'closed' and learned = false and source_id is not null order by exit_at asc");
  let n = 0;
  for (const t of rows) {
    const raw = num(t.pnl_pct);
    const x = t.spy_return_pct == null ? raw : raw - num(t.spy_return_pct);
    const outcome = x > 0.25 ? "win" : x < -0.25 ? "loss" : "flat";
    const w = clamp(0.5 + Math.abs(x) / 2, 0.5, 2);
    const src = (await q<any>("select * from sources where id = $1", [t.source_id]))[0];
    if (!src) continue;
    let a = num(src.alpha), b = num(src.beta);
    if (outcome === "win") a += w; else if (outcome === "loss") b += w; else { a += 0.15; b += 0.15; }
    const trust = a / (a + b);
    const delta = trust - num(src.trust);
    const note = `${t.symbol} ${raw >= 0 ? "+" : ""}${raw.toFixed(2)}%${t.spy_return_pct == null ? "" : ` (${x >= 0 ? "+" : ""}${x.toFixed(2)}% vs SPY)`} → ${outcome}`;
    await q(
      `update sources set alpha=$2, beta=$3, trust=$4, trades = trades + 1, wins = wins + $5, losses = losses + $6, total_pnl = total_pnl + $7, updated_at = now() where id = $1`,
      [src.id, a, b, trust, outcome === "win" ? 1 : 0, outcome === "loss" ? 1 : 0, num(t.pnl)]);
    await q("insert into source_trust_history(source_id, trust, delta, trade_id, outcome, note) values ($1,$2,$3,$4,$5,$6)", [src.id, trust, delta, t.id, outcome, note]);
    await q("update trades set learned = true where id = $1", [t.id]);
    await audit("learning", `${src.name}: trust ${num(src.trust).toFixed(3)} → ${trust.toFixed(3)} after ${note}`, { source: src.id, trade: t.id });
    n++;
  }
  return n;
}
