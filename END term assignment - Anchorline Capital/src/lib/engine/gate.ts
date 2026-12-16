import type { Rules } from "../rules";
import { HARD } from "../rules";

export interface GateContext {
  rules: Rules;
  nowEtMinutes: number;
  etDate: string;
  marketOpen: boolean;
  equity: number;
  cash: number;
  openCount: number;
  entriesToday: number;
  heldSymbols: Set<string>;
  pendingSymbols: Set<string>;
  dayPnlPct: number;
  halted: boolean;
}
export interface GateSignal {
  symbol: string; direction: string; score: number; confidence: number; sector: string | null; quoteVerified: boolean; engine: string; newsUrl?: string | null;
}
export interface GateVerdict { ok: boolean; code: string; reason: string }

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

/** Ordered, deterministic checks. First failure wins and its code is stored with the signal. */
export function riskGate(s: GateSignal, c: GateContext): GateVerdict {
  const r = c.rules;
  const no = (code: string, reason: string): GateVerdict => ({ ok: false, code, reason });
  if (c.halted || r.halted) return no("HALTED", "The system is halted (kill-switch).");
  if (!r.entries_enabled) return no("ENTRIES_OFF", "New entries are switched off by the current pilot conditions.");
  if (c.etDate < r.pilot_start || c.etDate > r.pilot_end) return no("OUTSIDE_WINDOW", `Outside the pilot window (${r.pilot_start} to ${r.pilot_end}).`);
  if (!c.marketOpen) return no("MARKET_CLOSED", "US market is closed; the signal waits for the next session.");
  if (c.nowEtMinutes < hm(r.entry_start_et)) return no("TOO_EARLY", `Entries open at ${r.entry_start_et} ET to avoid the opening auction volatility.`);
  const lastDayCutoff = c.etDate === r.pilot_end ? Math.min(hm(r.entry_end_et), hm("12:00")) : hm(r.entry_end_et);
  if (c.nowEtMinutes > lastDayCutoff) return no("TOO_LATE", `No new entries after ${String(Math.floor(lastDayCutoff / 60)).padStart(2, "0")}:${String(lastDayCutoff % 60).padStart(2, "0")} ET; there would be too little time for the exit plan.`);
  if (s.direction !== "bullish") return no("NOT_BULLISH", "The pilot is long-only; bearish news is used to avoid or exit, not to short.");
  if (!s.quoteVerified) return no("NO_EVIDENCE", "The model could not quote supporting text verbatim from the source.");
  if (s.confidence < r.min_confidence) return no("LOW_CONFIDENCE", `Model confidence ${(s.confidence * 100).toFixed(0)}% is below the ${(r.min_confidence * 100).toFixed(0)}% minimum.`);
  if (s.score < r.min_score) return no("LOW_SCORE", `Score ${s.score.toFixed(2)} is below the ${r.min_score.toFixed(2)} threshold.`);
  if (!s.newsUrl) return no("NO_LINK", "No source link is available to audit this trade.");
  if (r.excluded_symbols.includes(s.symbol)) return no("EXCLUDED_SYMBOL", `${s.symbol} is excluded by the current pilot conditions.`);
  if (s.sector && r.excluded_sectors.some((x) => s.sector!.toLowerCase().includes(x.toLowerCase()))) return no("EXCLUDED_SECTOR", `Sector "${s.sector}" is excluded by the current pilot conditions.`);
  if (r.allowed_sectors.length && !(s.sector && r.allowed_sectors.some((x) => s.sector!.toLowerCase().includes(x.toLowerCase())))) return no("SECTOR_NOT_ALLOWED", `Pilot conditions limit trading to: ${r.allowed_sectors.join(", ")}.`);
  if (c.heldSymbols.has(s.symbol) || c.pendingSymbols.has(s.symbol)) return no("ALREADY_HELD", `${s.symbol} is already held or has an order working; no pyramiding.`);
  if (c.openCount >= r.max_open_positions) return no("MAX_POSITIONS", `Already at the ${r.max_open_positions}-position limit.`);
  if (c.entriesToday >= r.max_entries_per_day) return no("DAILY_ENTRY_CAP", `Reached today's cap of ${r.max_entries_per_day} new entries.`);
  if (c.dayPnlPct <= -r.daily_loss_limit_pct) return no("DAILY_LOSS_LIMIT", `Day P/L ${c.dayPnlPct.toFixed(2)}% hit the -${r.daily_loss_limit_pct}% limit; no new risk today.`);
  if (c.cash < (Math.max(r.min_cash_pct, HARD.minCashPctFloor) / 100) * c.equity) return no("CASH_RESERVE", "Cash is already at or below the minimum reserve.");
  return { ok: true, code: "OK", reason: "All risk checks passed." };
}
