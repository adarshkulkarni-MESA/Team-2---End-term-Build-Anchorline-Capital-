import { NextResponse } from "next/server";
import { env, integrationFlags } from "@/lib/env";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Public, secret-free liveness probe (used by the external watchdog). */
export async function GET() {
  const flags = integrationFlags();
  let db = false, ageSec: number | null = null;
  try {
    const r = await q<any>("select last_finished from job_state where name = 'heartbeat'");
    db = true;
    if (r[0]?.last_finished) ageSec = Math.round((Date.now() - new Date(r[0].last_finished).getTime()) / 1000);
  } catch { /* db down */ }
  const stale = ageSec == null || ageSec > 20 * 60;
  const failing = [!db && "database", !flags.alpaca && "alpaca-keys", !flags.llm && "ai-key", !flags.mail && "mail-credentials"].filter(Boolean);
  return NextResponse.json({
    status: db && !stale && flags.alpaca ? "ok" : db ? "degraded" : "down",
    paperOnly: env.alpacaBase === "https://paper-api.alpaca.markets",
    integrations: flags, heartbeatAgeSec: ageSec, failing, at: new Date().toISOString(),
  }, { status: db ? 200 : 503, headers: { "cache-control": "no-store" } });
}
