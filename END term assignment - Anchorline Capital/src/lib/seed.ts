import { q } from "./db";
import { DEFAULT_RULES } from "./rules";
import { upsertSource } from "./ingest/common";

/** Illustrative allocation of the pooled portfolio across the 14 client families (sums to 100%). Editable in the database. */
export const FAMILY_SHARES = [12.5, 10, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 5, 5, 4.5];

export async function ensureSeed() {
  await q("insert into app_config(key, value, updated_by) values ('rules', $1::jsonb, 'seed') on conflict (key) do nothing", [JSON.stringify(DEFAULT_RULES)]);
  for (let i = 1; i <= 14; i++) {
    const code = String(i).padStart(2, "0");
    await q(
      `insert into families(id, code, name, contact, share_pct) values ($1,$2,$3,$4,$5) on conflict (id) do nothing`,
      [i, code, `Family ${code}`, `Point of contact, Family ${code}`, FAMILY_SHARES[i - 1]]);
  }
  await upsertSource("sec:8-K", "SEC EDGAR · Form 8-K", "filing", 0.85);
  await upsertSource("fed:press", "Federal Reserve · press releases", "macro", 0.9);
}
