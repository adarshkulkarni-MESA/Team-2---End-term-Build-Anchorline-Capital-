import { config } from "dotenv";
config({ path: ".env.development.local" });
config({ path: ".env.local" });
async function main() {
  if (!/127\.0\.0\.1/.test(process.env.ALPACA_BASE_URL ?? "")) throw new Error("dev script: refusing to run without the local mock broker");
  const { runTick } = await import("../../src/lib/engine/tick");
  const { q } = await import("../../src/lib/db");
  if (process.argv.includes("--open-hours")) {
    await q(`update app_config set value = value || '{"entry_start_et":"00:00","entry_end_et":"23:59"}'::jsonb where key='rules'`);
  }
  const out = await runTick((process.argv[2] as any) ?? "tick");
  console.log(JSON.stringify(out, null, 1).slice(0, 3500));
}
main().catch((e) => { console.error(e); process.exit(1); });
