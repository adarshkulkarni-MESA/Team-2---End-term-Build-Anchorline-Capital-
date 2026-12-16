import { createHmac, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";

export type Role = "karthik" | "anand" | "family";
export interface Session { role: Role; family?: number; name: string }

export const COOKIE = "al_session";
const key = () => new TextEncoder().encode(env.sessionSecret ?? "dev-only-insecure-secret-change-me-please-32chars");

export async function signSession(s: Session, ttl = "12h"): Promise<string> {
  return new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(ttl).sign(key());
}
export async function verifySession(token?: string | null): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return { role: payload.role as Role, family: payload.family as number | undefined, name: String(payload.name ?? "") };
  } catch { return null; }
}
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  return verifySession(jar.get(COOKIE)?.value);
}

/** Per-family passcode derived from a secret salt, so none is stored. */
export function familyPasscode(id: number): string {
  const code = String(id).padStart(2, "0");
  const h = createHmac("sha256", env.familySalt ?? "dev").update(`family-${code}`).digest("hex").slice(0, 8);
  return `fam${code}-${h}`;
}

const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function checkPasscode(role: Role, passcode: string, family?: number): Session | null {
  const p = passcode.trim();
  if (role === "karthik" && env.karthikPass && safeEq(p, env.karthikPass)) return { role, name: "Karthik · Investment Head" };
  if (role === "anand" && env.anandPass && safeEq(p, env.anandPass)) return { role, name: "Mr Anand · Owner" };
  if (role === "family" && family && family >= 1 && family <= 14 && safeEq(p.toLowerCase(), familyPasscode(family))) return { role, family, name: `Family ${String(family).padStart(2, "0")} · Point of contact` };
  return null;
}

/** For server components: redirect to /login unless the visitor's role is allowed. */
export async function requireRole(allowed: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!allowed.includes(s.role)) redirect(s.role === "karthik" ? "/console" : s.role === "anand" ? "/brief" : "/family");
  return s;
}

export const homeFor = (s: Session) => (s.role === "karthik" ? "/console" : s.role === "anand" ? "/brief" : "/family");
