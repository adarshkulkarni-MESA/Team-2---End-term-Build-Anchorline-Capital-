import { XMLParser } from "fast-xml-parser";
import { env } from "../env";
import { getKV, setKV } from "../rules";
import { fetchText, markFetch, stripHtml, storeItem, upsertSource, type RawItem } from "./common";
import { q } from "../db";

export const SEC_SOURCE = "sec:8-K";
const FEED = "https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=0&count=60&output=atom";
const MAX_DOCS_PER_RUN = 12;
/** 8-K items that can carry a price-moving event; the rest (votes, bylaws, exhibits-only) are skipped. */
const TRADABLE_ITEMS = new Set(["1.01", "1.02", "1.03", "2.01", "2.02", "2.05", "2.06", "3.01", "4.02", "5.01", "5.02", "7.01", "8.01"]);

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

async function tickerMap(): Promise<Record<string, string>> {
  const cached = await getKV<{ at: number; map: Record<string, string> }>("sec_ticker_map");
  if (cached && Date.now() - cached.at < 7 * 86_400_000) return cached.map;
  const raw = JSON.parse(await fetchText("https://www.sec.gov/files/company_tickers.json", env.secUserAgent, "application/json", 30_000));
  const map: Record<string, string> = {};
  for (const v of Object.values<any>(raw)) {
    const cik = String(v.cik_str).padStart(10, "0");
    if (!map[cik]) map[cik] = String(v.ticker).toUpperCase();
  }
  await setKV("sec_ticker_map", { at: Date.now(), map });
  return map;
}

const ITEM_NAMES: Record<string, string> = {
  "1.01": "Entry into a material definitive agreement", "1.02": "Termination of a material agreement",
  "1.03": "Bankruptcy or receivership", "2.01": "Completion of acquisition or disposition",
  "2.02": "Results of operations and financial condition", "2.03": "Creation of a direct financial obligation",
  "2.05": "Exit or disposal costs", "2.06": "Material impairments", "3.01": "Delisting notice",
  "3.02": "Unregistered sales of equity", "4.01": "Change of auditor", "4.02": "Non-reliance on prior financials",
  "5.01": "Change in control", "5.02": "Director or officer change", "5.07": "Shareholder vote results",
  "7.01": "Regulation FD disclosure", "8.01": "Other events",
};

async function filingText(cik: string, accNoDash: string): Promise<{ text: string; items: string[] }> {
  const base = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accNoDash}`;
  const idx = JSON.parse(await fetchText(`${base}/index.json`, env.secUserAgent, "application/json"));
  const files: { name: string; size?: string }[] = idx?.directory?.item ?? [];
  const htm = files.filter((f) => /\.(htm|html|txt)$/i.test(f.name) && !/index/i.test(f.name));
  const press = htm.find((f) => /ex-?99/i.test(f.name));
  const main = htm.find((f) => !/ex-?\d/i.test(f.name)) ?? htm[0];
  let mainText = "";
  if (main) mainText = stripHtml(await fetchText(`${base}/${main.name}`, env.secUserAgent, "text/html"));
  let pressText = "";
  if (press) {
    try { pressText = stripHtml(await fetchText(`${base}/${press.name}`, env.secUserAgent, "text/html")); } catch { /* exhibit optional */ }
  }
  const items = [...new Set([...mainText.matchAll(/Item\s+(\d\.\d{2})/gi)].map((m) => m[1]))];
  const text = [mainText.slice(0, 3500), pressText ? "--- EXHIBIT 99 ---\n" + pressText.slice(0, 6500) : ""].filter(Boolean).join("\n");
  return { text, items };
}

export async function ingestSec(): Promise<{ fetched: number; added: number; error?: string }> {
  await upsertSource(SEC_SOURCE, "SEC EDGAR · Form 8-K", "filing", 0.85);
  try {
    const [xml, map] = await Promise.all([fetchText(FEED, env.secUserAgent, "application/atom+xml"), tickerMap()]);
    const feed = parser.parse(xml)?.feed;
    const entries: any[] = [].concat(feed?.entry ?? []);
    let added = 0, docs = 0;
    for (const e of entries) {
      const m = /^(\S+)\s+-\s+(.*?)\s*\((\d{10})\)/.exec(String(e.title ?? ""));
      if (!m) continue;
      const [, form, company, cik] = m;
      if (!/^8-K/i.test(form)) continue;
      const ticker = map[cik];
      if (!ticker) continue;
      const link = typeof e.link === "object" ? e.link["@_href"] : String(e.link);
      const acc = /accession-number=([\d-]+)/.exec(String(e.id ?? ""))?.[1] ?? /(\d{10}-\d{2}-\d{6})/.exec(link)?.[1];
      if (!acc) continue;
      const feedItems = [...String(typeof e.summary === "object" ? e.summary["#text"] ?? "" : e.summary ?? "").matchAll(/Item\s+(\d\.\d{2})/gi)].map((x) => x[1]);
      if (feedItems.length && !feedItems.some((i) => TRADABLE_ITEMS.has(i))) continue; // e.g. votes, exhibits only
      const known = await q("select 1 from news_items where source_id = $1 and external_id = $2", [SEC_SOURCE, acc]);
      if (known.length) continue;
      if (docs >= MAX_DOCS_PER_RUN) break;
      docs++;
      let text = "", items: string[] = [];
      try { ({ text, items } = await filingText(cik, acc.replace(/-/g, ""))); } catch { /* fall back to headline only */ }
      const itemLabel = items.map((i) => `Item ${i} ${ITEM_NAMES[i] ?? ""}`.trim()).join("; ");
      const it: RawItem = {
        sourceId: SEC_SOURCE, externalId: acc, url: link,
        title: `${company.trim()} (${ticker}) files Form 8-K${itemLabel ? ": " + itemLabel : ""}`,
        summary: itemLabel || undefined, body: text || undefined,
        publishedAt: e.updated ? new Date(e.updated) : new Date(), symbols: [ticker],
      };
      const r = await storeItem(it);
      if (r === "new") added++;
    }
    await markFetch(SEC_SOURCE, true);
    return { fetched: entries.length, added };
  } catch (err: any) {
    await markFetch(SEC_SOURCE, false, err?.message);
    return { fetched: 0, added: 0, error: err?.message };
  }
}
