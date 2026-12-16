import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runTick, type JobName } from "@/lib/engine/tick";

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
  if (!authorised(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  if (!JOBS.has(job)) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  return NextResponse.json(await runTick(job as JobName));
}
export const GET = handle;
export const POST = handle;
