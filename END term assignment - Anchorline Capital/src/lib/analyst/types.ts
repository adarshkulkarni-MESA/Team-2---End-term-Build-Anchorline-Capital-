import { z } from "zod";

export const EVENT_TYPES = [
  "earnings_beat", "earnings_miss", "guidance_raise", "guidance_cut", "merger_acquisition", "buyback_dividend",
  "regulatory_approval", "regulatory_rejection", "contract_win", "product_launch", "analyst_upgrade", "analyst_downgrade",
  "legal_regulatory_risk", "management_change", "equity_offering", "distress", "macro_rates", "macro_data", "other",
] as const;

export const MACRO_ETFS = ["SPY", "QQQ", "IWM", "XLF", "XLE", "XLK", "XLV", "TLT"] as const;

export const AnalysisSchema = z.object({
  relevant: z.boolean(),
  symbols: z.array(z.string().regex(/^[A-Z.]{1,5}$/)).max(3),
  event_type: z.enum(EVENT_TYPES),
  direction: z.enum(["bullish", "bearish", "neutral"]),
  magnitude: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  priced_in: z.number().min(0).max(1),
  source_credibility: z.number().min(0).max(1),
  is_rumor: z.boolean(),
  sector: z.string().max(40),
  thesis: z.string().min(10).max(700),
  evidence_quote: z.string().max(400),
  risk_flags: z.array(z.string().max(80)).max(5),
});
export type Analysis = z.infer<typeof AnalysisSchema> & { quote_verified?: boolean; engine?: string; model?: string };

export interface AnalyzeInput {
  id: number; source: string; sourceKind: string; sourceTrust: number; title: string; text: string;
  publishedAt: Date | null; symbols: string[]; url: string;
}
