"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ago, label, pct, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { Card, Chip, Empty, ErrorNote, SectionTitle, Segmented, Skeleton, cx } from "@/components/ui";

function Funnel({ f }: { f: any }) {
  const steps = [["Items read", f.items], ["AI-analysed", f.analysed], ["Signals", f.signals], ["Traded", f.traded]];
  const max = Math.max(1, f.items);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{steps.map(([l, v]: any, i) => (
      <div key={l} className="rounded-2xl border border-line p-4"><div className="text-[11px] uppercase tracking-widest text-faint">{l}</div><div className="num text-3xl font-semibold">{v}</div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/25"><motion.div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" initial={{ width: 0 }} animate={{ width: `${(v / max) * 100}%` }} transition={{ duration: 1, delay: i * 0.12 }} /></div></div>))}</div>
  );
}

function Item({ n }: { n: any }) {
  const [open, setOpen] = useState(false);
  const a = n.analysis;
  const dir = a?.direction;
  return (
    <div className="rounded-2xl border border-line bg-black/5 transition-colors hover:border-violet/40">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start gap-4 p-4 text-left" aria-expanded={open}>
        <div className={cx("mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold", dir === "bullish" ? "bg-up/15 text-up" : dir === "bearish" ? "bg-down/15 text-down" : "bg-violet/10 text-faint")}>{dir === "bullish" ? "▲" : dir === "bearish" ? "▼" : "•"}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-faint"><span className="font-semibold text-dim">{n.source}</span><span>· {ago(n.at)}</span>{n.symbols.map((s: string) => <Chip key={s}>{s}</Chip>)}
            <Chip kind={n.status === "analyzed" ? "up" : n.status === "new" ? "amber" : undefined}>{n.status === "analyzed" ? "signal" : n.status === "new" ? "queued" : n.status}</Chip>{n.engine === "heuristic" && <Chip kind="amber">keyword fallback</Chip>}</div>
          <div className="mt-1 text-[14.5px] font-semibold leading-snug">{n.title}</div>
          {n.skip && <div className="mt-1 text-[12.5px] text-faint">Not traded: {n.skip}</div>}
          {n.signals?.map((s: any) => <div key={s.id} className="mt-1 text-[12.5px] text-dim"><b>{s.symbol}</b> signal score {Number(s.score).toFixed(2)} → <span className={s.status === "executed" ? "up-text" : s.status === "pending" ? "text-amber" : "text-faint"}>{s.status}</span>{s.reason ? ` · ${s.reason}` : ""}</div>)}
        </div>
        <span className={cx("mt-2 text-faint transition-transform", open && "rotate-180")}>⌄</span>
      </button>
      <AnimatePresence initial={false}>{open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          <div className="grid gap-4 border-t border-line p-4 md:grid-cols-[1fr_260px]">
            <div className="space-y-3 text-[13.5px] leading-relaxed">
              {a ? <><p><b className="text-violet">AI reading</b> · {label(a.event)} · {a.sector}<br />{a.thesis}</p>
                {a.quote && <blockquote className="border-l-2 border-violet pl-3 italic text-dim">“{a.quote}” <span className={cx("not-italic text-[11px]", a.verified ? "text-up" : "text-down")}>{a.verified ? "✓ verified in source" : "✗ not found in source"}</span></blockquote>}
                {a.flags?.length > 0 && <div className="flex flex-wrap gap-1.5">{a.flags.map((f: string) => <Chip key={f} kind="amber">⚠ {f}</Chip>)}</div>}</> : <p className="text-dim">Not analysed yet — {n.status === "new" ? "waiting in the queue." : "no analysis stored."}</p>}
              {n.summary && <p className="text-[12.5px] text-faint">Source summary: {n.summary.slice(0, 380)}{n.summary.length > 380 ? "…" : ""}</p>}
              <a className="inline-block text-[13px] font-semibold text-cyan hover:underline" href={n.url} target="_blank" rel="noreferrer">Open the original ↗</a>
            </div>
            {a && <div className="space-y-2 rounded-xl border border-line p-3 text-[12.5px]">{([["Impact", a.magnitude], ["Confidence", a.confidence], ["Priced in", a.pricedIn], ["Source credibility", a.credibility]] as [string, number][]).map(([l, v]) => (
              <div key={l}><div className="flex justify-between"><span className="text-dim">{l}</span><b className="num">{v?.toFixed(2)}</b></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/25"><div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" style={{ width: `${(v ?? 0) * 100}%` }} /></div></div>))}
              <div className="pt-1 text-faint">Source trust now {n.sourceTrust.toFixed(2)}</div></div>}
          </div></motion.div>)}</AnimatePresence>
    </div>
  );
}

export default function NewsPage() {
  const [status, setStatus] = useState("all");
  const [qy, setQy] = useState("");
  const [source, setSource] = useState("");
  const { data, error } = useLive<any>(`/api/data/news?status=${status}&q=${encodeURIComponent(qy)}&source=${source}`, 15_000);
  const sources = useLive<any[]>("/api/data/sources", 120_000);
  return (
    <>
      <SectionTitle title="News intelligence" sub="What the system reads, how it judges credibility, and why most items never become trades." />
      {data ? <Funnel f={data.funnel} /> : <Skeleton className="h-24" />}
      <Card className="my-4 p-4"><div className="flex flex-wrap items-center gap-3">
        <input className="input !w-64 !py-2" placeholder="Search headline or ticker…" value={qy} onChange={(e) => setQy(e.target.value)} />
        <Segmented id="ns" value={status} onChange={setStatus} options={[{ v: "all", label: "All" }, { v: "analyzed", label: "Signals" }, { v: "skipped", label: "Skipped" }, { v: "new", label: "Queued" }, { v: "error", label: "Errors" }]} />
        <select className="input !w-56 !py-2" value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{(sources.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div></Card>
      <ErrorNote error={error} />
      <div className="space-y-2.5">{!data ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-20" />) : data.items.length === 0 ? <Card><Empty icon="✦" title="No news yet" hint="Items appear after the first ingest pass. If sources show errors on the System page, they are listed there honestly." /></Card> : data.items.map((n: any) => <Item key={n.id} n={n} />)}</div>
    </>
  );
}
