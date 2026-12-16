import { NextResponse } from "next/server";
import { COOKIE, checkControlCode, getSession, signSession } from "@/lib/auth";

const attempts = new Map<string, { n: number; at: number }>();

/** Unlocks Karthik's write actions for this browser session. */
export async function POST(req: Request) {
  const s = await getSession();
  if (s?.role !== "karthik") return NextResponse.json({ error: "Open Karthik's view first." }, { status: 403 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const a = attempts.get(ip);
  const fresh = !a || Date.now() - a.at > 60_000;
  if (!fresh && a!.n >= 6) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  if (!checkControlCode(String(body.code ?? ""))) {
    attempts.set(ip, { n: fresh ? 1 : a!.n + 1, at: fresh ? Date.now() : a!.at });
    return NextResponse.json({ error: "That control code isn't right." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await signSession({ ...s, controls: true }, "4h"), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 4 * 3600 });
  return res;
}
