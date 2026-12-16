import { neon, types } from "@neondatabase/serverless";
import { env } from "./env";

// Keep calendar dates as plain "YYYY-MM-DD" strings (the driver would otherwise build JS Dates shifted by timezone).
types.setTypeParser(1082, (v: string) => v);

type Row = Record<string, any>;
let _sql: ReturnType<typeof neon> | null = null;

function client() {
  if (!_sql) {
    if (!env.databaseUrl) throw new Error("DATABASE_URL is not configured");
    _sql = neon(env.databaseUrl);
  }
  return _sql;
}

/** Run a parameterised query and return rows. */
export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await (client() as any).query(text, params);
  return (Array.isArray(res) ? res : res.rows) as T[];
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

/** Run statements atomically. */
export async function tx(statements: { text: string; params?: unknown[] }[]) {
  const s = client() as any;
  return s.transaction(statements.map((st) => s.query(st.text, st.params ?? [])));
}

export const num = (v: unknown, d = 0): number => {
  const n = typeof v === "number" ? v : v == null ? NaN : Number(v);
  return Number.isFinite(n) ? n : d;
};
