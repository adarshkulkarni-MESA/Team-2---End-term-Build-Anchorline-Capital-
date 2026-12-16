import { isoIst } from "../time";

export interface ExplainInput {
  side: "BUY"; qty: number; symbol: string; limitPrice: number; weightPct: number; equity: number;
  headline: string; sourceName: string; url: string; publishedAt: Date | null;
  thesis: string; quote: string; eventType: string;
  magnitude: number; confidence: number; pricedIn: number; freshness: number; credibility: number; score: number; sourceTrust: number;
  stop: number; target: number; stopPct: number; targetPct: number; deadline: string; maxHold: number; engine: string; checks: number;
}

/** Human-readable, checkable justification stored with every trade and quoted in the daily email. */
export function buildExplanation(x: ExplainInput): string {
  const pub = x.publishedAt ? `${x.publishedAt.toISOString().replace("T", " ").slice(0, 16)} UTC (${isoIst(x.publishedAt)} IST)` : "time unknown";
  return [
    `${x.side} ${x.qty} ${x.symbol} (limit $${x.limitPrice.toFixed(2)}, about ${x.weightPct.toFixed(1)}% of a $${Math.round(x.equity).toLocaleString("en-US")} portfolio).`,
    `TRIGGER: "${x.headline}" — ${x.sourceName}, published ${pub}. Source: ${x.url}`,
    `EVENT: ${x.eventType.replace(/_/g, " ")}. READING (${x.engine}): ${x.thesis}`,
    x.quote ? `EVIDENCE (verbatim from the source): "${x.quote}"` : "",
    `SCORE ${x.score.toFixed(2)} = magnitude ${x.magnitude.toFixed(2)} × confidence ${x.confidence.toFixed(2)} × (1 − priced-in ${x.pricedIn.toFixed(2)}) × freshness ${x.freshness.toFixed(2)} × (0.4 + credibility ${x.credibility.toFixed(2)}); source trust is currently ${x.sourceTrust.toFixed(2)}.`,
    `RISK: all ${x.checks} gate checks passed. Exit plan, whichever comes first: stop-loss $${x.stop.toFixed(2)} (−${x.stopPct}%), take-profit $${x.target.toFixed(2)} (+${x.targetPct}%), or forced sale by ${x.deadline} (${x.maxHold}-trading-day limit).`,
  ].filter(Boolean).join("\n");
}
