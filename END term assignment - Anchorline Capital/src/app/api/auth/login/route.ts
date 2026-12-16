import { NextResponse } from "next/server";
import { COOKIE, checkPasscode, homeFor, signSession, type Role } from "@/lib/auth";

const attempts = new Map<string, { n: number; at: number }>();

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const a = attempts.get(ip);
  if (a && Date.now() - a.at < 60_000 && a.n >= 8) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const role = body.role as Role;
  const s = checkPasscode(role, String(body.passcode ?? ""), body.family ? Number(body.family) : undefined);
  if (!s) {
    attempts.set(ip, { n: (a && Date.now() - a.at < 60_000 ? a.n : 0) + 1, at: a && Date.now() - a.at < 60_000 ? a.at : Date.now() });
    return NextResponse.json({ error: "That passcode isn't right." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true, home: homeFor(s) });
  res.cookies.set(COOKIE, await signSession(s), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 12 * 3600 });
  return res;
}
