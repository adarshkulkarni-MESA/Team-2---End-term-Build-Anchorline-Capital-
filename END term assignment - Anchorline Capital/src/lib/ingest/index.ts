import { audit } from "../audit";
import { ingestAlpacaNews } from "./alpacaNews";
import { ingestRss } from "./rss";
import { ingestSec } from "./sec";

export async function ingestAll() {
  const [sec, an, rss] = await Promise.allSettled([ingestSec(), ingestAlpacaNews(), ingestRss()]);
  const val = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : { error: String((r as any).reason?.message ?? (r as any).reason) });
  const out = { sec: val(sec), alpacaNews: val(an), rss: val(rss) };
  const added = Number((out.sec as any).added ?? 0) + Number((out.alpacaNews as any).added ?? 0) + Number((out.rss as any).added ?? 0);
  if (added > 0) await audit("ingest", `Ingested ${added} new news item(s)`, out);
  return { added, ...out };
}
