import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runTick, type JobName } from "@/lib/engine/tick";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOBS = new Set(["tick", "mail", "ingest", "trade", "report", "snapshot"]);

function authorised(req: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return false;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.headers.get("x-cron-secret") ?? "";
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(req: Request, ctx: { params: Promise<{ job: string }> }) {
  const { job } = await ctx.params;
  if (!JOBS.has(job)) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  if (!authorised(req)) {
    // Keyless public heartbeat (lets the GitHub Actions scheduler run without any secret): only the full
    // pipeline pass, and at most once every 4 minutes. A flood of calls therefore cannot cause extra work or spend.
    if (job !== "tick") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const last = await one<{ age: number }>("select extract(epoch from (now() - last_started))::float as age from job_state where name = 'lease:tick'");
    if (last && last.age < 240) return NextResponse.json({ job, skipped: `throttled (last run ${Math.round(last.age)}s ago)` });
  }
  return NextResponse.json(await runTick(job as JobName));
}
export const GET = handle;
export const POST = handle;
