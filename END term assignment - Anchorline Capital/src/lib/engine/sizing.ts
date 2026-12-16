export interface SizeInput {
  equity: number; cash: number; price: number; ask: number; score: number;
  maxPositionPct: number; minCashPct: number; existingValue: number; hardCapPct: number; slippagePct: number;
}
export interface SizeResult { qty: number; notional: number; limitPrice: number; weightPct: number; reason?: string }

/** Conviction-scaled position size (3% .. max), clipped by the 10% hard cap, the cash reserve and existing exposure. */
export function sizePosition(i: SizeInput): SizeResult {
  const limitPrice = round2(Math.max(i.price, i.ask || 0) * (1 + i.slippagePct / 100));
  const target = Math.min(i.maxPositionPct, Math.max(3, 2.5 + 12 * i.score));
  const capPct = Math.min(target, i.hardCapPct);
  const capValue = (capPct / 100) * i.equity - i.existingValue;
  const cashRoom = i.cash - (i.minCashPct / 100) * i.equity;
  const budget = Math.min(capValue, cashRoom);
  if (budget <= 0) return { qty: 0, notional: 0, limitPrice, weightPct: 0, reason: cashRoom <= 0 ? "cash reserve would be breached" : "position cap already reached" };
  // size on the worst-case fill (the limit price) so the cap can never be exceeded
  const qty = Math.floor(budget / limitPrice);
  if (qty < 1) return { qty: 0, notional: 0, limitPrice, weightPct: 0, reason: "budget buys less than one share" };
  const notional = qty * limitPrice;
  return { qty, notional, limitPrice, weightPct: ((notional + i.existingValue) / i.equity) * 100 };
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
