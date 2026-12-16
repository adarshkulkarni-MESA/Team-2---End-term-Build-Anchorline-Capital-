"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { PriceChart } from "@/components/charts";
import { ago, pct, tone, usd, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { StatusChip, TradeDrawer } from "@/components/trade";
import { Card, Chip, Drawer, Empty, ErrorNote, SectionTitle, Segmented, Skeleton, cx } from "@/components/ui";

function SymbolPanel({ symbol, onTrade }: { symbol: string; onTrade: (id: number) => void }) {
  const { data, loading } = useLive<any>(`/api/data/symbol?s=${symbol}`, 60_000);
  const marks = (data?.trades ?? []).flatMap((t: any) => [
    ...(t.entryAt && t.entryPrice ? [{ t: new Date(t.entryAt).getTime(), kind: "buy" as const, price: t.entryPrice }] : []),
    ...(t.exitAt && t.exitPrice ? [{ t: new Date(t.exitAt).getTime(), kind: "sell" as const, price: t.exitPrice }] : []),
  ]);
  return (
    <div className="p-6 pt-14 md:p-8 md:pt-14">
      <h2 className="display text-4xl font-semibold">{symbol}</h2>
      <p className="text-sm text-dim">Price history with every buy and sell this system made, then its full trade history and the news seen for this ticker.</p>
      <div className="mt-5 rounded-2xl border border-line p-4">{loading && !data ? <Skeleton className="h-[220px]" /> : <PriceChart bars={(data?.bars ?? []).map((b: any) => ({ t: b.t, c: b.c }))} marks={marks} height={240} />}</div>
      <h3 className="display mb-2 mt-6 text-sm font-semibold uppercase tracking-widest text-faint">Trade history ({data?.trades?.length ?? 0})</h3>
      <div className="space-y-2">{(data?.trades ?? []).map((t: any) => (
        <button key={t.id} onClick={() => onTrade(t.id)} className="w-full rounded-2xl border border-line p-3 text-left transition-colors hover:border-violet/60 hover:bg-violet/10">
          <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><StatusChip t={t} /><span className="text-[12px] text-faint">#{t.id} · {when(t.entryAt ?? t.createdAt)}</span></div><span className={cx("num font-semibold", tone(t.pnl))}>{t.pnl == null ? "open" : usd(t.pnl, { sign: true })}</span></div>
          <div className="mt-1.5 line-clamp-2 text-[13px] text-dim">“{t.headline}”</div></button>))}
        {data && !data.trades.length && <p className="text-sm text-dim">No trades in this ticker yet.</p>}</div>
      <h3 className="display mb-2 mt-6 text-sm font-semibold uppercase tracking-widest text-faint">News seen</h3>
      <div className="space-y-2">{(data?.news ?? []).map((n: any) => (
        <a key={n.id} href={n.url} target="_blank" rel="noreferrer" className="block rounded-xl border border-line p-3 text-[13px] hover:border-cyan/60"><div className="flex justify-between gap-2 text-[11.5px] text-faint"><span>{n.source}</span><span>{ago(n.at)} · {n.status}{n.skip ? ` (${n.skip})` : ""}</span></div><div className="mt-1">{n.title} <span className="text-cyan">↗</span></div></a>))}
        {data && !data.news.length && <p className="text-sm text-dim">No news items stored for this ticker.</p>}</div>
    </div>
  );
}

function Stocks() {
  const router = useRouter();
  const sp = useSearchParams();
  const sym = sp.get("s");
  const [tradeId, setTradeId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "open" | "won" | "lost">("all");
  const [sort, setSort] = useState<"recent" | "pnl" | "trades">("recent");
  const [qy, setQy] = useState("");
  const { data, error } = useLive<any[]>("/api/data/symbols", 15_000);
  const list = useMemo(() => {
    let l = (data ?? []).filter((s) => (filter === "open" ? s.open > 0 : filter === "won" ? s.pnl > 0 : filter === "lost" ? s.pnl < 0 : true) && s.symbol.includes(qy.toUpperCase()));
    l = [...l].sort((a, b) => (sort === "pnl" ? b.pnl - a.pnl : sort === "trades" ? b.trades - a.trades : String(b.lastAt).localeCompare(String(a.lastAt))));
    return l;
  }, [data, filter, sort, qy]);
  const setSym = (s: string | null) => router.replace(s ? `/console/stocks?s=${s}` : "/console/stocks", { scroll: false });
  return (
    <>
      <SectionTitle title="Stocks" sub="Every ticker the pilot has touched. Click a card for price history with our buys and sells, trades and news." right={
        <div className="flex flex-wrap items-center gap-2"><input className="input !w-36 !py-1.5" placeholder="Ticker…" value={qy} onChange={(e) => setQy(e.target.value)} />
          <Segmented id="sf" value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "open", label: "Open" }, { v: "won", label: "Winning" }, { v: "lost", label: "Losing" }]} />
          <Segmented id="ss" value={sort} onChange={setSort} options={[{ v: "recent", label: "Recent" }, { v: "pnl", label: "P/L" }, { v: "trades", label: "Trades" }]} /></div>} />
      <ErrorNote error={error} />
      {!data ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div> : list.length === 0 ? <Card><Empty icon="▦" title="No stocks yet" hint={data.length ? "No ticker matches these filters." : "Tickers appear here after the first order is placed."} /></Card> :
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((s, i) => (
          <Card key={s.symbol} as="button" delay={Math.min(i, 8) * 0.03} onClick={() => setSym(s.symbol)} className="p-5 hover:-translate-y-0.5">
            <div className="flex items-start justify-between"><div><div className="display text-3xl font-semibold">{s.symbol}</div><div className="text-[12px] text-faint">{s.sector ?? "sector n/a"} · last {ago(s.lastAt)}</div></div>
              <div className="text-right"><div className={cx("num text-xl font-semibold", tone(s.pnl))}>{usd(s.pnl, { sign: true })}</div><div className="text-[11.5px] text-faint">realised</div></div></div>
            <div className="mt-3 flex flex-wrap gap-1.5">{s.open > 0 && <Chip kind="cyan">● open{s.live ? ` ${pct(s.live.unrealisedPct)}` : ""}</Chip>}<Chip>{s.trades} trade{s.trades === 1 ? "" : "s"}</Chip>{s.closed > 0 && <Chip kind={s.wins / s.closed >= 0.5 ? "up" : "down"}>{s.wins}/{s.closed} wins</Chip>}</div>
            <div className="mt-3 line-clamp-2 text-[12.5px] text-dim">“{s.lastHeadline}”</div></Card>))}</div>}
      <Drawer open={!!sym} onClose={() => setSym(null)} title="Stock detail" width={720}>{sym && <SymbolPanel symbol={sym} onTrade={setTradeId} />}</Drawer>
      <TradeDrawer id={tradeId} onClose={() => setTradeId(null)} />
    </>
  );
}
export default function Page() { return <Suspense><Stocks /></Suspense>; }
