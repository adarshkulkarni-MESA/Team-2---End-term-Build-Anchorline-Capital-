import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
config({ path: ".env.local" });
config();
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing");
  const sql = neon(url) as any;
  const ddl = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8")
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const statements = ddl.split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
  for (const s of statements) await sql.query(s);
  console.log(`Applied ${statements.length} statements.`);
  const { ensureSeed } = await import("../src/lib/seed");
  await ensureSeed();
  console.log("Seeded rules, families and source priors.");
}
main().catch((e) => { console.error(e); process.exit(1); });
