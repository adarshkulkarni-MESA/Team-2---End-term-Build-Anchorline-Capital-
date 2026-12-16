import { z } from "zod";
import { q, one } from "./db";

/** Limits no email, model or bug may ever loosen. They come straight from the pilot brief. */
export const HARD = {
  maxPositionPct: 10,      // no single stock above 10% of the portfolio
  maxHoldTradingDays: 3,   // every position closed within three trading days
  minCashPctFloor: 5,      // the account must never run out of cash
  startEquity: 100_000,
} as const;

export const RulesSchema = z.object({
  pilot_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pilot_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  max_position_pct: z.number().min(0.5).max(HARD.maxPositionPct),
  min_cash_pct: z.number().min(HARD.minCashPctFloor).max(90),
  max_hold_days: z.number().int().min(1).max(HARD.maxHoldTradingDays),
  max_open_positions: z.number().int().min(1).max(20),
  max_entries_per_day: z.number().int().min(0).max(30),
  min_score: z.number().min(0.1).max(0.95),
  min_confidence: z.number().min(0.3).max(0.99),
  stop_loss_pct: z.number().min(0.5).max(15),
  take_profit_pct: z.number().min(1).max(40),
  daily_loss_limit_pct: z.number().min(0.5).max(10),
  min_price: z.number().min(1).max(500),
  max_chase_pct: z.number().min(0.5).max(15),
  excluded_symbols: z.array(z.string()),
  excluded_sectors: z.array(z.string()),
  allowed_sectors: z.array(z.string()),
  entries_enabled: z.boolean(),
  halted: z.boolean(),
  entry_start_et: z.string().regex(/^\d{2}:\d{2}$/),
  entry_end_et: z.string().regex(/^\d{2}:\d{2}$/),
  report_time_et: z.string().regex(/^\d{2}:\d{2}$/),
});
export type Rules = z.infer<typeof RulesSchema>;

export const DEFAULT_RULES: Rules = {
  pilot_start: "2026-12-14",
  pilot_end: "2026-12-18",
  max_position_pct: 8,
  min_cash_pct: 15,
  max_hold_days: 3,
  max_open_positions: 10,
  max_entries_per_day: 8,
  min_score: 0.3,
  min_confidence: 0.6,
  stop_loss_pct: 4,
  take_profit_pct: 8,
  daily_loss_limit_pct: 2,
  min_price: 5,
  max_chase_pct: 4,
  excluded_symbols: [],
  excluded_sectors: [],
  allowed_sectors: [],
  entries_enabled: true,
  halted: false,
  entry_start_et: "09:45",
  entry_end_et: "15:00",
  report_time_et: "08:30",
};

export const RULE_LABELS: Record<keyof Rules, string> = {
  pilot_start: "Pilot start date",
  pilot_end: "Pilot end date (flat by then)",
  max_position_pct: "Max position size (% of portfolio)",
  min_cash_pct: "Minimum cash reserve (%)",
  max_hold_days: "Max holding period (trading days)",
  max_open_positions: "Max open positions",
  max_entries_per_day: "Max new entries per day",
  min_score: "Min signal score to trade",
  min_confidence: "Min model confidence to trade",
  stop_loss_pct: "Stop-loss (%)",
  take_profit_pct: "Take-profit (%)",
  daily_loss_limit_pct: "Daily loss limit (%)",
  min_price: "Min share price ($)",
  max_chase_pct: "Skip if already up more than (%)",
  excluded_symbols: "Excluded tickers",
  excluded_sectors: "Excluded sectors",
  allowed_sectors: "Only trade sectors",
  entries_enabled: "New entries enabled",
  halted: "System halted",
  entry_start_et: "Entries start (ET)",
  entry_end_et: "Entries stop (ET)",
  report_time_et: "Daily report time (ET)",
};

let cache: { at: number; rules: Rules } | null = null;

export async function getRules(force = false): Promise<Rules> {
  if (!force && cache && Date.now() - cache.at < 5_000) return cache.rules;
  const rows = await q<{ value: any }>("select value from app_config where key = 'rules'");
  const merged = { ...DEFAULT_RULES, ...(rows[0]?.value ?? {}) };
  const parsed = RulesSchema.safeParse(merged);
  const rules = parsed.success ? parsed.data : DEFAULT_RULES;
  cache = { at: Date.now(), rules };
  return rules;
}

export async function saveRules(next: Rules, by: string): Promise<void> {
  const v = RulesSchema.parse(next);
  await q(
    `insert into app_config(key, value, updated_by) values ('rules', $1::jsonb, $2)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [JSON.stringify(v), by],
  );
  cache = null;
}

export async function getKV<T = any>(key: string): Promise<T | null> {
  const r = await one<{ value: T }>("select value from app_config where key = $1", [key]);
  return r?.value ?? null;
}
export async function setKV(key: string, value: unknown, by = "system"): Promise<void> {
  await q(
    `insert into app_config(key, value, updated_by) values ($1, $2::jsonb, $3)
     on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`,
    [key, JSON.stringify(value), by],
  );
}
