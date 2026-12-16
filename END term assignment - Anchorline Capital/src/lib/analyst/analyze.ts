import { q, num } from "../db";
import { audit, todayLlmSpend } from "../audit";
import { env } from "../env";
import { computeScore } from "../engine/score";
import { analyzeHeuristic } from "./heuristic";
import { analyzeWithLlm } from "./llm";
import { MACRO_ETFS, type Analysis, type AnalyzeInput } from "./types";

const norm = (s: string) => s.toLowerCase().replace(/[“”"'’‘]/g, "").replace(/\s+/g, " ").trim();

export function quoteVerified(quote: string, haystack: string): boolean {
  const qn = norm(quote);
  if (qn.length < 12) return false;
  return norm(haystack).includes(qn);
}

export async function analyzePending(maxItems = 10): Promise<{ analyzed: number; signals: number; skipped: number; errors: number }> {
  const useLlm = !!env.anthropicKey;
  const rows = await q<any>(
    `select n.*, s.name as source_name, s.kind as source_kind, s.trust as source_trust
       from news_items n join sources s on s.id = n.source_id
      where n.status = 'new' and n.attempts < 3
      order by n.published_at desc nulls last limit $1`, [maxItems]);
  let analyzed = 0, signals = 0, skipped = 0, errors = 0;
  for (const r of rows) {
    if (useLlm && (await todayLlmSpend()) >= env.llmBudgetUsd) {
      await audit("budget", `Daily model budget of $${env.llmBudgetUsd} reached; analysis paused until tomorrow`, undefined, "warn");
      break;
    }
    const text = [r.summary, r.body].filter(Boolean).join("\n\n");
    const input: AnalyzeInput = {
      id: r.id, source: r.source_name, sourceKind: r.source_kind, sourceTrust: num(r.source_trust), title: r.title, text,
      publishedAt: r.published_at ? new Date(r.published_at) : null, symbols: r.symbols ?? [], url: r.url,
    };
    try {
      const a: Analysis = useLlm ? await analyzeWithLlm(input) : analyzeHeuristic(input);
      a.quote_verified = a.relevant ? quoteVerified(a.evidence_quote, `${r.title}\n${text}`) : false;
      const allowed = new Set<string>([...(r.symbols ?? []), ...(r.source_id === "fed:press" || !(r.symbols ?? []).length ? MACRO_ETFS : [])]);
      const syms = a.symbols.filter((s) => allowed.has(s));
      let made = 0;
      if (a.relevant && a.direction !== "neutral" && syms.length && !a.is_rumor) {
        for (const sym of syms.slice(0, 2)) {
          const sc = computeScore({
            magnitude: a.magnitude, confidence: a.confidence, pricedIn: a.priced_in, llmCredibility: a.source_credibility,
            sourceTrust: num(r.source_trust), publishedAt: input.publishedAt,
          });
          await q(
            `insert into signals(news_id, symbol, direction, event_type, magnitude, confidence, credibility, priced_in, freshness, score, sector, thesis, evidence_quote, status, decision_code, decision_reason)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
            [r.id, sym, a.direction, a.event_type, a.magnitude, a.confidence, sc.credibility, a.priced_in, sc.freshness, sc.score,
              a.sector, a.thesis, a.evidence_quote, "pending", null, null]);
          made++; signals++;
        }
      }
      await q(
        `update news_items set status = $2, analysis = $3::jsonb, analysis_engine = $4, analyzed_at = now(), attempts = attempts + 1, skip_reason = $5 where id = $1`,
        [r.id, made ? "analyzed" : "skipped", JSON.stringify(a), a.engine ?? "llm",
          made ? null : !a.relevant ? "not a specific tradable event" : a.is_rumor ? "rumour" : a.direction === "neutral" ? "no clear direction" : "no tradable symbol"]);
      analyzed++;
      if (!made) skipped++;
    } catch (e: any) {
      errors++;
      await q("update news_items set attempts = attempts + 1, status = case when attempts + 1 >= 3 then 'error' else status end, skip_reason = $2 where id = $1",
        [r.id, `analysis error: ${String(e?.message).slice(0, 160)}`]);
      await audit("analysis", `Analysis failed for news #${r.id}: ${e?.message}`, undefined, "warn");
    }
  }
  if (analyzed) await audit("analysis", `Analyzed ${analyzed} item(s) → ${signals} signal(s), ${skipped} skipped`, { engine: useLlm ? env.analystModel : "heuristic" });
  return { analyzed, signals, skipped, errors };
}
