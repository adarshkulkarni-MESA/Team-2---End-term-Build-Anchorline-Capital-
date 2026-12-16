import { XMLParser } from "fast-xml-parser";
import { env } from "../env";
import { fetchText, markFetch, storeItem, stripHtml, upsertSource } from "./common";

interface Feed { id: string; name: string; kind: string; trust: number; url: string; macro?: boolean }

export const FEEDS: Feed[] = [
  { id: "rss:prnewswire", name: "PR Newswire · company releases", kind: "wire", trust: 0.6, url: "https://www.prnewswire.com/rss/news-releases-list.rss" },
  // GlobeNewswire is intentionally not listed: it returns 403 to cloud/datacenter traffic (bot protection), and we do not
  // disguise the client to get around that. Ticker-tagged wire coverage comes from the Alpaca news feed and SEC filings.
  { id: "fed:press", name: "Federal Reserve · press releases", kind: "macro", trust: 0.9, url: "https://www.federalreserve.gov/feeds/press_all.xml", macro: true },
];

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", cdataPropName: "__cdata" });
const txt = (v: any): string => (v == null ? "" : typeof v === "object" ? String(v.__cdata ?? v["#text"] ?? "") : String(v));

/** "(NASDAQ: AAPL)" / "(NYSE: BA)" style exchange tags used in company releases. */
export function extractTickers(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\((?:NASDAQ|Nasdaq|NYSE|NYSE American|NYSE MKT|AMEX)\s*(?:GS|GM|CM)?\s*:\s*([A-Z]{1,5})\)/g)) out.add(m[1]);
  return [...out];
}

export async function ingestRss(): Promise<{ fetched: number; added: number; errors: string[] }> {
  let fetched = 0, added = 0;
  const errors: string[] = [];
  for (const feed of FEEDS) {
    await upsertSource(feed.id, feed.name, feed.kind, feed.trust);
    try {
      const xml = await fetchText(feed.url, env.secUserAgent, "application/rss+xml, application/xml, text/xml");
      const root = parser.parse(xml);
      const items: any[] = [].concat(root?.rss?.channel?.item ?? root?.feed?.entry ?? []);
      fetched += items.length;
      for (const it of items.slice(0, 40)) {
        const title = stripHtml(txt(it.title));
        const desc = stripHtml(txt(it.description ?? it.summary ?? it["content:encoded"]));
        const link = txt(typeof it.link === "object" && it.link?.["@_href"] ? it.link["@_href"] : it.link);
        if (!title || !link) continue;
        const symbols = feed.macro ? [] : extractTickers(`${title} ${desc}`).slice(0, 3);
        if (!feed.macro && symbols.length === 0) continue; // cannot be tied to a tradable company
        const r = await storeItem({
          sourceId: feed.id, externalId: txt(it.guid) || link, url: link, title, summary: desc.slice(0, 1800),
          publishedAt: it.pubDate ? new Date(txt(it.pubDate)) : it.updated ? new Date(txt(it.updated)) : new Date(), symbols,
        });
        if (r === "new") added++;
      }
      await markFetch(feed.id, true);
    } catch (e: any) {
      errors.push(`${feed.id}: ${e?.message}`);
      await markFetch(feed.id, false, e?.message);
    }
  }
  return { fetched, added, errors };
}
