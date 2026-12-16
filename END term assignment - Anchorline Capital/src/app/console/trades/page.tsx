"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ago, day, label, pct, tone, usd, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { StatusChip, TradeDrawer } from "@/components/trade";
import { Card, Chip, Empty, ErrorNote, SectionTitle, Segmented, Skeleton, cx } from "@/components/ui";

function Ledger() {
  const router = useRouter();
  const sp = useSearchParams();
  const sel = sp.get("trade") ? Number(sp.get("trade")) : null;
  const [status, setStatus] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [qy, setQy] = useState("");
  const [source, setSource] = useState("");
  const qs = new URLSearchParams({ status, outcome, ...(from && { from }), ...(to && { to }), ...(qy && { q: qy }), ...(source && { source }) }).toString();
  const { data, error } = useLive<any[]>(`/api/data/trades?${qs}`, 15_000);
  const sources = useLive<any[]>("/api/data/sources", 120_000);
  const sum = useMemo(() => { const c = (data ?? []).filter((t) => t.status === "closed"); return { n: data?.length ?? 0, pnl: c.reduce((s, t) => s + (t.pnl ?? 0), 0), wins: c.filter((t) => (t.pnl ?? 0) > 0).length, closed: c.length }; }, [data]);
  const setSel = (id: number | null) => router.replace(id ? `/console/trades?trade=${id}` : "/console/trades", { scroll: false });
  const csv = () => {
    const rows = [["id", "symbol", "status", "qty", "entry_price", "entry_at", "exit_price", "exit_at", "exit_reason", "pnl", "pnl_pct", "source", "headline", "news_url"], ...(data ?? []).map((t) => [t.id, t.symbol, t.status, t.qty, t.entryPrice, t.entryAt, t.exitPrice, t.exitAt, t.exitReason, t.pnl, t.pnlPct, t.sourceName, `"${String(t.headline).replace(/"/g, '""')}"`, t.newsUrl])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" })); a.download = "anchorline-trades.csv"; a.click();
  };
  return (
    <>
      <SectionTitle title="Trade ledger" sub="Every order the system placed, with its written reason. Filter, search and open any row." right={<button className="btn" onClick={csv} disabled={!data?.length}>Export CSV</button>} />
      <Card className="mb-4 p-4"><div className="flex flex-wrap items-center gap-3">
        <input className="input !w-56 !py-2" placeholder="Search ticker or headline…" value={qy} onChange={(e) => setQy(e.target.value)} />
        <Segmented id="st" value={status} onChange={setStatus} options={[{ v: "all", label: "All" }, { v: "open", label: "Open" }, { v: "closed", label: "Closed" }, { v: "pending", label: "Working" }]} />
        <Segmented id="oc" value={outcome} onChange={setOutcome} options={[{ v: "all", label: "Any result" }, { v: "win", label: "Wins" }, { v: "loss", label: "Losses" }]} />
        <label className="flex items-center gap-2 text-[12px] text-faint">From <input type="date" className="input !w-40 !py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-[12px] text-faint">To <input type="date" className="input !w-40 !py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <select className="input !w-52 !py-2" value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{(sources.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        {(qy || from || to || source || status !== "all" || outcome !== "all") && <button className="text-[12.5px] font-semibold text-violet hover:underline" onClick={() => { setQy(""); setFrom(""); setTo(""); setSource(""); setStatus("all"); setOutcome("all"); }}>Clear</button>}
      </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]"><Chip>{sum.n} shown</Chip><Chip kind={sum.pnl >= 0 ? "up" : "down"}>realised {usd(sum.pnl, { sign: true })}</Chip><Chip>{sum.closed ? `${sum.wins}/${sum.closed} wins` : "no closed trades"}</Chip></div></Card>
      <ErrorNote error={error} />
      <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="tbl">
        <thead><tr><th>Trade</th><th>Status</th><th className="text-right">Qty / entry</th><th className="text-right">Exit</th><th className="text-right">P/L</th><th>Reason (news)</th><th>Source</th></tr></thead>
        <tbody>{!data ? <tr><td colSpan={7}><Skeleton className="h-24" /></td></tr> : data.length === 0 ? <tr><td colSpan={7}><Empty icon="≣" title="No trades match" hint="Trades appear here the moment an order is placed." /></td></tr> :
          data.map((t) => (
            <tr key={t.id} onClick={() => setSel(t.id)}>
              <td><div className="display text-[16px] font-semibold">{t.symbol}</div><div className="text-[11.5px] text-faint">#{t.id} · {day(t.entryAt ?? t.createdAt)}</div></td>
              <td><StatusChip t={t} /></td>
              <td className="num text-right">{t.qty} <span className="text-faint">@</span> {usd(t.entryPrice)}</td>
              <td className="num text-right">{t.exitPrice ? usd(t.exitPrice) : <span className="text-faint">by {t.deadline}</span>}<div className="text-[11px] text-faint">{label(t.exitReason)}</div></td>
              <td className={cx("num text-right font-semibold", tone(t.pnl))}>{t.pnl == null ? "—" : usd(t.pnl, { sign: true })}<div className="text-[11.5px] font-normal">{t.pnlPct == null ? "" : pct(t.pnlPct)}</div></td>
              <td className="max-w-[340px]"><div className="line-clamp-2 text-dim">{t.headline}</div></td>
              <td className="text-[12px] text-dim">{t.sourceName}<div className="text-faint">trust {t.sourceTrust?.toFixed(2) ?? "—"}</div></td>
            </tr>))}</tbody></table></div></Card>
      <TradeDrawer id={sel} onClose={() => setSel(null)} onSymbol={(s) => router.push(`/console/stocks?s=${s}`)} />
    </>
  );
}
export default function Page() { return <Suspense><Ledger /></Suspense>; }
