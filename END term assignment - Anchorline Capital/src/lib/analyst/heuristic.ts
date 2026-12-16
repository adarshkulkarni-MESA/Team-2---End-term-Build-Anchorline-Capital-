import type { Analysis, AnalyzeInput } from "./types";

/**
 * Keyword fallback used ONLY when no ANTHROPIC_API_KEY is configured. It is deliberately
 * conservative (low magnitude and confidence) and every analysis it produces is tagged
 * engine="heuristic" so nothing downstream can mistake it for the AI reader.
 */
const BULL: [RegExp, Analysis["event_type"], number][] = [
  [/raises? (?:its |full[- ]year |fiscal )?(?:guidance|outlook|forecast)/i, "guidance_raise", 0.5],
  [/(?:record|beats?|exceed(?:s|ed)?) (?:quarterly |revenue|earnings|results|expectations)/i, "earnings_beat", 0.45],
  [/(?:to be acquired|definitive agreement to acquire|agreed to be acquired|merger agreement)/i, "merger_acquisition", 0.6],
  [/(?:fda )?(?:approval|approves|approved|clearance) (?:of|for)/i, "regulatory_approval", 0.5],
  [/(?:share )?(?:repurchase|buyback) (?:program|authorization)/i, "buyback_dividend", 0.3],
  [/(?:awarded|wins?|secures?) (?:a )?(?:\$[\d.,]+ ?(?:million|billion) )?contract/i, "contract_win", 0.4],
];
const BEAR: [RegExp, Analysis["event_type"], number][] = [
  [/(?:lowers?|cuts?|reduces?|withdraws?) (?:its )?(?:full[- ]year )?(?:guidance|outlook|forecast)/i, "guidance_cut", 0.5],
  [/(?:misses?|below expectations|disappointing)/i, "earnings_miss", 0.4],
  [/(?:chapter 11 (?:petition|filing)|files? for bankruptcy|non-reliance on previously issued|delisting notice)/i, "distress", 0.7],
  [/(?:public offering|at-the-market offering|dilut)/i, "equity_offering", 0.35],
  [/(?:subpoena|investigation|class action|recall)/i, "legal_regulatory_risk", 0.35],
];

export function analyzeHeuristic(input: AnalyzeInput): Analysis {
  // Legal boilerplate (forward-looking-statement risk lists) sits at the end of releases; only read the lead.
  const hay = `${input.title}\n${input.text.slice(0, 2500)}`.split(/forward-looking statements?/i)[0];
  const hit = (list: typeof BULL) => list.map(([re, t, m]) => ({ m: re.exec(hay), t, mag: m })).filter((x) => x.m);
  const bull = hit(BULL), bear = hit(BEAR);
  const best = [...bull.map((x) => ({ ...x, d: "bullish" as const })), ...bear.map((x) => ({ ...x, d: "bearish" as const }))]
    .sort((a, b) => b.mag - a.mag)[0];
  if (!best || !input.symbols.length || (bull.length && bear.length)) {
    return {
      relevant: false, symbols: [], event_type: "other", direction: "neutral", magnitude: 0, confidence: 0.2, priced_in: 0.5,
      source_credibility: input.sourceTrust, is_rumor: false, sector: "Unknown",
      thesis: "No specific, unambiguous catalyst found by the keyword reader.", evidence_quote: "", risk_flags: ["heuristic engine"],
      engine: "heuristic", model: "keyword-v1",
    };
  }
  const start = Math.max(0, (best.m!.index ?? 0) - 60);
  const quote = hay.slice(start, start + 220).replace(/\s+/g, " ").trim();
  return {
    relevant: true, symbols: input.symbols.slice(0, 2), event_type: best.t, direction: best.d,
    magnitude: Math.min(0.5, best.mag), confidence: 0.62, priced_in: 0.4, source_credibility: input.sourceTrust, is_rumor: false,
    sector: "Unknown",
    thesis: `Keyword match for "${best.t.replace(/_/g, " ")}" in the ${input.source} text. Produced by the fallback keyword reader (no AI model configured); treat with extra caution.`,
    evidence_quote: quote, risk_flags: ["heuristic engine"], engine: "heuristic", model: "keyword-v1",
  };
}
