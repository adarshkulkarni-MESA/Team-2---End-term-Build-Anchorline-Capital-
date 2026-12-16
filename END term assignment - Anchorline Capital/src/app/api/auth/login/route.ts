import { NextResponse } from "next/server";
import { COOKIE, homeFor, openSession, signSession, type Role } from "@/lib/auth";

/** Direct sign-in: pick a view, no passcode. Read-only views are open; Karthik's controls need /api/auth/unlock. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const s = openSession(body.role as Role, body.family ? Number(body.family) : undefined);
  if (!s) return NextResponse.json({ error: "Choose a view to continue." }, { status: 400 });
  const res = NextResponse.json({ ok: true, home: homeFor(s) });
  res.cookies.set(COOKIE, await signSession(s), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 12 * 3600 });
  return res;
}
