import { NextResponse } from "next/server";
import { publicSummary } from "@/lib/views";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await publicSummary(), { headers: { "cache-control": "public, max-age=10" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
