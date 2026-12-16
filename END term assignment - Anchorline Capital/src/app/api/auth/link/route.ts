import { NextResponse } from "next/server";
import { COOKIE, getSession, homeFor, signSession, verifySession } from "@/lib/auth";

/** GET ?t=<token>: sign in from a share link. POST (Karthik only): mint a share link for a role. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const s = await verifySession(url.searchParams.get("t"));
  if (!s) return NextResponse.redirect(new URL("/login?error=link", url));
  const res = NextResponse.redirect(new URL(homeFor(s), url));
  res.cookies.set(COOKIE, await signSession(s, "12h"), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 12 * 3600 });
  return res;
}

export async function POST(req: Request) {
  const me = await getSession();
  if (me?.role !== "karthik") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const role = body.role === "anand" ? "anand" : body.role === "family" ? "family" : "karthik";
  const family = role === "family" ? Math.min(14, Math.max(1, Number(body.family) || 1)) : undefined;
  const name = role === "karthik" ? "Karthik · Investment Head" : role === "anand" ? "Mr Anand · Owner" : `Family ${String(family).padStart(2, "0")} · Point of contact`;
  const token = await signSession({ role, family, name }, "14d");
  return NextResponse.json({ url: `${new URL(req.url).origin}/api/auth/link?t=${token}` });
}
