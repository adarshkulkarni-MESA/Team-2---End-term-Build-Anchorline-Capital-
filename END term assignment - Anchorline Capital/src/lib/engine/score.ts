export interface ScoreInput {
  magnitude: number; confidence: number; pricedIn: number; llmCredibility: number; sourceTrust: number; publishedAt: Date | null; now?: Date;
}
export interface ScoreParts { freshness: number; credibility: number; score: number }

/** Freshness: full value for 30 min, then a 6-hour half-life; zero after 20 hours. */
export function freshness(publishedAt: Date | null, now: Date = new Date()): number {
  if (!publishedAt) return 0.5;
  const ageMin = (now.getTime() - publishedAt.getTime()) / 60_000;
  if (ageMin > 20 * 60) return 0;
  if (ageMin <= 30) return 1;
  return Math.max(0.15, Math.pow(0.5, (ageMin - 30) / 360));
}

/** Blend of the learned source trust and the model's reading of the text itself. */
export const credibility = (sourceTrust: number, llm: number) => 0.65 * sourceTrust + 0.35 * llm;

export function computeScore(i: ScoreInput): ScoreParts {
  const fr = freshness(i.publishedAt, i.now);
  const cred = credibility(i.sourceTrust, i.llmCredibility);
  const raw = i.magnitude * i.confidence * (1 - i.pricedIn) * fr * (0.4 + cred);
  return { freshness: fr, credibility: cred, score: Math.max(0, Math.min(1, raw)) };
}
