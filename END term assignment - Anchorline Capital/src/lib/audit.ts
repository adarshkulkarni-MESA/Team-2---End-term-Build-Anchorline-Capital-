import { q } from "./db";
import { env } from "./env";

export async function audit(kind: string, message: string, data?: unknown, level: "info" | "warn" | "error" = "info") {
  try {
    await q("insert into audit_log(level, kind, message, data) values ($1,$2,$3,$4::jsonb)", [
      level, kind, message.slice(0, 600), data === undefined ? null : JSON.stringify(data),
    ]);
  } catch {
    // auditing must never take the pipeline down
    console.error("[audit-failed]", kind, message);
  }
}

export async function logLlmCost(model: string, purpose: string, tokensIn: number, tokensOut: number) {
  const p = env.llmPrice();
  const usd = (tokensIn * p.in + tokensOut * p.out) / 1_000_000;
  try {
    await q(
      `insert into cost_log(day, provider, model, purpose, tokens_in, tokens_out, usd)
       values ((now() at time zone 'America/New_York')::date, $6, $1, $2, $3, $4, $5)`,
      [model, purpose, tokensIn, tokensOut, usd, env.llmProvider ?? 'anthropic'],
    );
  } catch { /* ignore */ }
  return usd;
}

export async function todayLlmSpend(): Promise<number> {
  const r = await q<{ s: string }>(
    "select coalesce(sum(usd),0) s from cost_log where day = (now() at time zone 'America/New_York')::date and provider = 'anthropic'",
  );
  return Number(r[0]?.s ?? 0);
}
