import { describe, it, expect } from "vitest";
import { sizePosition } from "../src/lib/engine/sizing";
import { computeScore, freshness, credibility } from "../src/lib/engine/score";
import { riskGate, type GateContext, type GateSignal } from "../src/lib/engine/gate";
import { DEFAULT_RULES, HARD, RulesSchema } from "../src/lib/rules";
import { addTradingDays, tradingDaysBetween, isWeekdayTradingDay, etParts } from "../src/lib/time";
import { parseIntentHeuristic } from "../src/lib/mail/command";

const base = { equity: 100_000, cash: 100_000, price: 100, ask: 100, score: 0.6, maxPositionPct: 8, minCashPct: 15, existingValue: 0, hardCapPct: 10, slippagePct: 0.2 };

describe("position sizing", () => {
  it("never exceeds the 10% hard cap even if rules allow more", () => {
    const r = sizePosition({ ...base, maxPositionPct: 50, score: 1 });
    expect(r.weightPct).toBeLessThanOrEqual(10);
    expect(r.qty).toBeGreaterThan(0);
  });
  it("sizes on the limit price so a worst-case fill stays under the cap", () => {
    const r = sizePosition({ ...base, maxPositionPct: 10, score: 1, price: 333.33, ask: 333.33 });
    expect(r.qty * r.limitPrice).toBeLessThanOrEqual(10_000);
  });
  it("respects the cash reserve", () => {
    const r = sizePosition({ ...base, cash: 15_500 });
    expect(r.notional).toBeLessThanOrEqual(500);
    const none = sizePosition({ ...base, cash: 15_000 });
    expect(none.qty).toBe(0);
    expect(none.reason).toMatch(/cash/);
  });
  it("counts existing exposure", () => {
    const r = sizePosition({ ...base, existingValue: 8_000, maxPositionPct: 8 });
    expect(r.qty).toBe(0);
  });
  it("scales with conviction", () => {
    const lo = sizePosition({ ...base, score: 0.1 }), hi = sizePosition({ ...base, score: 0.6 });
    expect(hi.weightPct).toBeGreaterThan(lo.weightPct);
  });
});

describe("scoring", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  it("freshness: full, decays, and expires", () => {
    expect(freshness(new Date(now.getTime() - 10 * 60_000), now)).toBe(1);
    expect(freshness(new Date(now.getTime() - (30 + 360) * 60_000), now)).toBeCloseTo(0.5, 2);
    expect(freshness(new Date(now.getTime() - 21 * 3_600_000), now)).toBe(0);
  });
  it("blends source trust with model credibility", () => expect(credibility(1, 0)).toBeCloseTo(0.65));
  it("score is bounded and falls when already priced in", () => {
    const a = computeScore({ magnitude: 0.9, confidence: 0.9, pricedIn: 0, llmCredibility: 0.9, sourceTrust: 0.9, publishedAt: now, now });
    const b = computeScore({ magnitude: 0.9, confidence: 0.9, pricedIn: 0.8, llmCredibility: 0.9, sourceTrust: 0.9, publishedAt: now, now });
    expect(a.score).toBeLessThanOrEqual(1);
    expect(b.score).toBeLessThan(a.score);
  });
  it("a low-trust source scores lower than a high-trust one", () => {
    const mk = (t: number) => computeScore({ magnitude: 0.7, confidence: 0.8, pricedIn: 0.2, llmCredibility: 0.7, sourceTrust: t, publishedAt: now, now }).score;
    expect(mk(0.9)).toBeGreaterThan(mk(0.3));
  });
});

describe("risk gate", () => {
  const sig: GateSignal = { symbol: "ABC", direction: "bullish", score: 0.6, confidence: 0.8, sector: "Technology", quoteVerified: true, engine: "llm", newsUrl: "https://example.com/x" };
  const ctx = (o: Partial<GateContext> = {}): GateContext => ({
    rules: { ...DEFAULT_RULES }, nowEtMinutes: 10 * 60, etDate: "2026-12-15", marketOpen: true, equity: 100_000, cash: 90_000,
    openCount: 0, entriesToday: 0, heldSymbols: new Set(), pendingSymbols: new Set(), dayPnlPct: 0, halted: false, ...o,
  });
  it("passes a clean signal", () => expect(riskGate(sig, ctx()).ok).toBe(true));
  it.each([
    ["HALTED", ctx({ halted: true }), sig],
    ["OUTSIDE_WINDOW", ctx({ etDate: "2026-12-20" }), sig],
    ["MARKET_CLOSED", ctx({ marketOpen: false }), sig],
    ["TOO_EARLY", ctx({ nowEtMinutes: 9 * 60 + 31 }), sig],
    ["TOO_LATE", ctx({ nowEtMinutes: 15 * 60 + 30 }), sig],
    ["NOT_BULLISH", ctx(), { ...sig, direction: "bearish" }],
    ["NO_EVIDENCE", ctx(), { ...sig, quoteVerified: false }],
    ["LOW_CONFIDENCE", ctx(), { ...sig, confidence: 0.2 }],
    ["LOW_SCORE", ctx(), { ...sig, score: 0.05 }],
    ["NO_LINK", ctx(), { ...sig, newsUrl: null }],
    ["ALREADY_HELD", ctx({ heldSymbols: new Set(["ABC"]) }), sig],
    ["MAX_POSITIONS", ctx({ openCount: 99 }), sig],
    ["DAILY_LOSS_LIMIT", ctx({ dayPnlPct: -5 }), sig],
    ["CASH_RESERVE", ctx({ cash: 10_000 }), sig],
  ] as const)("rejects with %s", (code, c, s) => expect(riskGate(s as GateSignal, c as GateContext).code).toBe(code));
  it("last pilot day stops entries at midday", () => {
    expect(riskGate(sig, ctx({ etDate: DEFAULT_RULES.pilot_end, nowEtMinutes: 13 * 60 })).code).toBe("TOO_LATE");
  });
  it("honours excluded symbols and sectors", () => {
    expect(riskGate(sig, ctx({ rules: { ...DEFAULT_RULES, excluded_symbols: ["ABC"] } })).code).toBe("EXCLUDED_SYMBOL");
    expect(riskGate(sig, ctx({ rules: { ...DEFAULT_RULES, excluded_sectors: ["technology"] } })).code).toBe("EXCLUDED_SECTOR");
    expect(riskGate(sig, ctx({ rules: { ...DEFAULT_RULES, allowed_sectors: ["energy"] } })).code).toBe("SECTOR_NOT_ALLOWED");
  });
});

describe("rules envelope", () => {
  it("defaults sit inside the hard limits", () => {
    expect(DEFAULT_RULES.max_position_pct).toBeLessThanOrEqual(HARD.maxPositionPct);
    expect(DEFAULT_RULES.max_hold_days).toBeLessThanOrEqual(HARD.maxHoldTradingDays);
    expect(DEFAULT_RULES.min_cash_pct).toBeGreaterThanOrEqual(HARD.minCashPctFloor);
    expect(RulesSchema.safeParse(DEFAULT_RULES).success).toBe(true);
  });
  it("schema rejects a position cap above 10% or a hold above 3 days", () => {
    expect(RulesSchema.safeParse({ ...DEFAULT_RULES, max_position_pct: 15 }).success).toBe(false);
    expect(RulesSchema.safeParse({ ...DEFAULT_RULES, max_hold_days: 5 }).success).toBe(false);
    expect(RulesSchema.safeParse({ ...DEFAULT_RULES, min_cash_pct: 1 }).success).toBe(false);
  });
});

describe("trading calendar", () => {
  it("skips weekends and holidays", () => {
    expect(isWeekdayTradingDay("2026-12-19")).toBe(false);
    expect(isWeekdayTradingDay("2026-12-25")).toBe(false);
    expect(addTradingDays("2026-12-17", 1)).toBe("2026-12-18");
    expect(addTradingDays("2026-12-18", 1)).toBe("2026-12-21");
    expect(addTradingDays("2026-12-14", 2)).toBe("2026-12-16");
    expect(tradingDaysBetween("2026-12-14", "2026-12-18")).toBe(4);
  });
  it("converts to New York time", () => {
    const p = etParts(new Date("2026-12-16T14:30:00Z"));
    expect(p.date).toBe("2026-12-16");
    expect(p.minutes).toBe(9 * 60 + 30);
  });
});

describe("emailed commands (offline parser)", () => {
  it("recognises stop / pause / resume", () => {
    expect(parseIntentHeuristic("STOP", "").command).toBe("stop");
    expect(parseIntentHeuristic("Please pause new trades", "").command).toBe("pause");
    expect(parseIntentHeuristic("resume", "").command).toBe("resume");
  });
  it("extracts numeric and exclusion changes", () => {
    const i = parseIntentHeuristic("Pilot conditions", "Keep stop-loss 3%.\nMaximum position size 6%.\nAvoid TSLA, NVDA and energy stocks.");
    const by = Object.fromEntries(i.changes.map((c) => [c.param, c.value]));
    expect(i.intent).toBe("rule_change");
    expect(by.stop_loss_pct).toBe(3);
    expect(by.max_position_pct).toBe(6);
    expect(by.excluded_symbols).toEqual(["TSLA", "NVDA"]);
    expect(by.excluded_sectors).toEqual(["energy"]);
  });
  it("treats chit-chat as noise", () => expect(parseIntentHeuristic("Lunch", "see you at noon").intent).toBe("noise"));
});
