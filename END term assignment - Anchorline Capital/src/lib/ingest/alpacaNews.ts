import { alpaca, alpacaConfigured } from "../alpaca";
import { getKV, setKV } from "../rules";
import { markFetch, storeItem, upsertSource, stripHtml } from "./common";

const KNOWN: Record<string, [string, number]> = {
  benzinga: ["Benzinga", 0.62],
};

export async function ingestAlpacaNews(): Promise<{ fetched: number; added: number; error?: string }> {
  if (!alpacaConfigured()) return { fetched: 0, added: 0, error: "Alpaca keys not configured" };
  const seen = new Set<string>();
  try {
    const cursor = await getKV<{ start: string }>("alpaca_news_cursor");
    const start = cursor?.start ?? new Date(Date.now() - 14 * 3_600_000).toISOString();
    const news = await alpaca.news({ start, limit: 50 });
    let added = 0, newest = start;
    for (const n of news) {
      const syms: string[] = (n.symbols ?? []).filter((s: string) => /^[A-Z.]{1,5}$/.test(s));
      if (syms.length < 1 || syms.length > 3) continue; // roundups are not a specific event
      const key = String(n.source ?? "unknown").toLowerCase();
      const id = `alpaca:${key}`;
      if (!seen.has(id)) {
        const [name, trust] = KNOWN[key] ?? [key.charAt(0).toUpperCase() + key.slice(1), 0.5];
        await upsertSource(id, `${name} (via Alpaca News)`, "newsroom", trust);
        seen.add(id);
      }
      const r = await storeItem({
        sourceId: id, externalId: String(n.id), url: n.url, title: n.headline,
        summary: n.summary ? stripHtml(n.summary) : undefined,
        publishedAt: new Date(n.created_at), symbols: syms,
      });
      if (r === "new") added++;
      if (n.created_at > newest) newest = n.created_at;
    }
    await setKV("alpaca_news_cursor", { start: newest });
    for (const id of seen) await markFetch(id, true);
    return { fetched: news.length, added };
  } catch (e: any) {
    for (const id of seen) await markFetch(id, false, e?.message);
    return { fetched: 0, added: 0, error: e?.message };
  }
}
