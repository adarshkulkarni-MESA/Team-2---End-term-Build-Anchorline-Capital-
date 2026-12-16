import { createHash } from "node:crypto";
import { q, one } from "../db";

export interface RawItem {
  sourceId: string;
  externalId: string;
  url: string;
  title: string;
  summary?: string;
  body?: string;
  publishedAt?: Date | null;
  symbols: string[];
}

export const PRIOR_STRENGTH = 6;

export async function upsertSource(id: string, name: string, kind: string, baseTrust: number) {
  await q(
    `insert into sources(id, name, kind, base_trust, alpha, beta, trust)
     values ($1,$2,$3,$4,$5,$6,$4) on conflict (id) do nothing`,
    [id, name, kind, baseTrust, baseTrust * PRIOR_STRENGTH, (1 - baseTrust) * PRIOR_STRENGTH],
  );
}

export async function markFetch(id: string, ok: boolean, error?: string) {
  await q(
    "update sources set last_fetch_at = now(), last_fetch_ok = $2, last_error = $3, updated_at = now() where id = $1",
    [id, ok, ok ? null : (error ?? "unknown").slice(0, 300)],
  );
}

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/tr>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:nbsp|#160|#xa0);/gi, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&(?:rsquo|lsquo);|&#x201[89];/gi, "'").replace(/&(?:ldquo|rdquo);|&#x201[cd];/gi, '"')
    .replace(/&(?:mdash|ndash);|&#x201[34];/gi, "-").replace(/&hellip;/g, "...").replace(/&(?:trade|reg|copy);/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function titleHash(title: string): string {
  const norm = title.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  return createHash("sha1").update(norm).digest("hex");
}

const MAX_AGE_HOURS = 20;

/** Persist an item; returns "new" | "dup" | "stale". */
export async function storeItem(it: RawItem): Promise<"new" | "dup" | "stale"> {
  const existing = await one("select id from news_items where source_id = $1 and external_id = $2", [it.sourceId, it.externalId]);
  if (existing) return "dup";
  const hash = titleHash(it.title);
  const published = it.publishedAt ?? null;
  const ageH = published ? (Date.now() - published.getTime()) / 3_600_000 : 0;
  let status = "new";
  let skip: string | null = null;
  if (ageH > MAX_AGE_HOURS) { status = "skipped"; skip = "stale"; }
  else {
    const same = await one(
      "select id from news_items where content_hash = $1 and fetched_at > now() - interval '48 hours' limit 1", [hash]);
    if (same) { status = "skipped"; skip = "duplicate of an earlier item"; }
  }
  await q(
    `insert into news_items(source_id, external_id, url, title, summary, body, published_at, symbols, content_hash, status, skip_reason)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing`,
    [it.sourceId, it.externalId, it.url, it.title.slice(0, 500), it.summary?.slice(0, 2000) ?? null, it.body?.slice(0, 12000) ?? null,
      published, it.symbols, hash, status, skip],
  );
  await q("update sources set items_seen = items_seen + 1, last_item_at = coalesce($2, now()) where id = $1", [it.sourceId, published]);
  return status === "new" ? "new" : skip === "stale" ? "stale" : "dup";
}

export async function fetchText(url: string, ua: string, accept = "*/*", timeoutMs = 20_000): Promise<string> {
  const res = await fetch(url, { headers: { "user-agent": ua, accept }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.text();
}
