"use client";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Donut, EquityChart, PnlBars } from "@/components/charts";
import { ago, day, label, pct, tone, usd, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { SetupBanner } from "@/components/setup";
import { TradeDrawer } from "@/components/trade";
import { Card, Chip, Count, Empty, ErrorNote, Meter, Ring, SectionTitle, Segmented, Skeleton, cx } from "@/components/ui";

const COLORS = ["#8b7bff", "#29e0f0", "#3df5a7", "#ffc24b", "#ff7ad9", "#6ea8ff", "#ff9a5c", "#b6f56a", "#c26bff", "#5ad1b8"];

function Overview() {
  const router = useRouter();
  const sp = useSearchParams();
  const sel = sp.get("trade") ? Number(sp.get("trade")) : null;
  const [range, setRange] = useState<"1D" | "1W" | "1M">("1W");
  const [spy, setSpy] = useState(true);
  const ov = useLive<any>("/api/data/overview", 10_000);
  const eq = useLive<any>(`/api/data/equity?range=${range}`, 30_000);
  const open = useLive<any[]>("/api/data/trades?status=open", 15_000);
  const closed = useLive<any[]>("/api/data/trades?status=closed", 30_000);
  const audit = useLive<any[]>("/api/data/audit", 15_000);
  const o = ov.data;
  const setSel = (id: number | null) => router.replace(id ? `/console?trade=${id}` : "/console", { scroll: false });
  const bySymbol = useMemo(() => new Map((open.data ?? []).map((t) => [t.symbol, t])), [open.data]);
  const donut = useMemo(() => {
    if (!o?.account) return [];
    const ps = (o.positions as any[]).map((p, i) => ({ label: p.symbol, value: p.value, color: COLORS[i % COLORS.length] }));
    return [...ps, { label: "Cash", value: o.account.cash, color: "rgba(148,163,255,.35)" }];
  }, [o]);
  const pnlItems = useMemo(() => [...(closed.data ?? [])].reverse().slice(-24).map((t) => ({ id: t.id, symbol: t.symbol, pnl: t.pnl ?? 0 })), [closed.data]);
  const a = o?.account;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[12px] font-semibold uppercase tracking-[.22em] text-violet">Investment head · full picture</p><h1 className="display text-3xl font-semibold md:text-4xl">Pilot overview</h1></div>
        {o && <div className="flex flex-wrap items-center gap-2"><Chip kind={o.rules.halted ? "down" : o.rules.entries_enabled ? "up" : "amber"}>{o.rules.halted ? "HALTED" : o.rules.entries_enabled ? "entries on" : "entries paused"}</Chip><Chip>{o.daysLeft} trading day{o.daysLeft === 1 ? "" : "s"} left</Chip><Chip>window {o.rules.pilot_start.slice(5)} → {o.rules.pilot_end.slice(5)}</Chip></div>}
      </div>
      <ErrorNote error={ov.error} />
      {o && <SetupBanner flags={o.flags} alpacaError={o.alpacaError} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {!o ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-[112px]" />) : <>
          <Card className="col-span-2 p-5 lg:col-span-1" delay={0}><div className="text-[11px] uppercase tracking-widest text-faint">Portfolio value</div><div className="num mt-1 text-[28px] font-semibold">{a ? <Count value={a.equity} format={(n) => usd(n)} /> : "—"}</div><div className="mt-1 text-[12px] text-faint">started at $100,000</div></Card>
          <Card className="p-5" delay={0.05}><div className="text-[11px] uppercase tracking-widest text-faint">Today</div><div className={cx("num mt-1 text-2xl font-semibold", tone(a?.dayPl))}>{a ? <Count value={a.dayPl} format={(n) => usd(n, { sign: true })} /> : "—"}</div><div className={cx("text-[12px]", tone(a?.dayPlPct))}>{a ? pct(a.dayPlPct) : ""}</div></Card>
          <Card className="p-5" delay={0.1}><div className="text-[11px] uppercase tracking-widest text-faint">Since start</div><div className={cx("num mt-1 text-2xl font-semibold", tone(a?.totalPl))}>{a ? <Count value={a.totalPlPct} format={(n) => pct(n)} /> : "—"}</div><div className="text-[12px] text-faint">{o.spyPct != null ? <>SPY {pct(o.spyPct)} · {a && a.totalPlPct - o.spyPct >= 0 ? "ahead" : "behind"} <b className={tone(a ? a.totalPlPct - o.spyPct : 0)}>{pct(a ? a.totalPlPct - o.spyPct : 0)}</b></> : a ? usd(a.totalPl, { sign: true }) : ""}</div></Card>
          <Card className="p-5" delay={0.15}><div className="flex items-center gap-3"><Ring value={o.stats.completed} max={20} size={62} color="var(--cyan)"><span className="num text-[15px] font-semibold">{o.stats.completed}</span></Ring><div><div className="text-[11px] uppercase tracking-widest text-faint">Completed</div><div className="text-[13px] text-dim">of 20 required</div></div></div></Card>
          <Card className="p-5" delay={0.2}><div className="text-[11px] uppercase tracking-widest text-faint">Win rate</div><div className="num mt-1 text-2xl font-semibold">{o.stats.winRate == null ? "—" : <Count value={o.stats.winRate} format={(n) => `${n.toFixed(0)}%`} />}</div><div className={cx("text-[12px]", tone(o.stats.realised))}>realised {usd(o.stats.realised, { sign: true })}</div></Card></>}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="p-5" delay={0.1}>
          <SectionTitle title="Portfolio performance" sub={eq.data?.source === "alpaca" ? "Equity history straight from the Alpaca paper account · ▲ buys ▼ sells (click to open)" : eq.data?.source === "snapshots" ? "From the system’s own account snapshots" : undefined}
            right={<div className="flex items-center gap-2"><button onClick={() => setSpy(!spy)} className={cx("chip", spy && "cyan")}>SPY overlay</button><Segmented id="range" value={range} onChange={setRange} options={[{ v: "1D", label: "1D" }, { v: "1W", label: "1W" }, { v: "1M", label: "1M" }]} /></div>} />
          {eq.data ? (eq.data.points.length > 1 ? <EquityChart points={eq.data.points} markers={eq.data.markers} base={eq.data.base} showSpy={spy} onMarker={(m) => setSel(m.trade)} /> : <Empty title="No equity history yet" hint="The curve starts as soon as the paper account is connected and sampled." />) : <Skeleton className="h-[320px]" />}
        </Card>
        <div className="space-y-4">
          <Card className="p-5" delay={0.15}><SectionTitle title="Allocation" />
            {o?.account ? <div className="flex flex-col items-center gap-3"><Donut items={donut} centre={{ top: `${o.account.investedPct.toFixed(0)}%`, bottom: "invested" }} /><div className="flex flex-wrap justify-center gap-x-3 gap-y-1">{donut.slice(0, 8).map((d) => <span key={d.label} className="flex items-center gap-1.5 text-[11.5px] text-dim"><i className="h-2 w-2 rounded-full" style={{ background: d.color }} />{d.label}</span>)}</div></div> : <Skeleton className="h-[200px]" />}</Card>
          <Card className="space-y-4 p-5" delay={0.2}><SectionTitle title="Risk limits" />
            <Meter label="Largest position" value={o?.account ? o.maxWeight : null} limit={10} />
            <Meter label="Cash reserve" value={o?.account ? o.account.cashPct : null} limit={o?.rules.min_cash_pct ?? 15} invert warnAt={0.9} />
            <Meter label="Open positions" value={o ? o.stats.open + o.stats.pending : null} limit={o?.rules.max_open_positions ?? 10} unit="" />
            <Meter label="Day loss" value={o?.account ? Math.max(0, -o.account.dayPlPct) : null} limit={o?.rules.daily_loss_limit_pct ?? 2} />
          </Card>
        </div>
      </div>

      <div className="mt-8"><SectionTitle title="Open positions" sub="Click a card for the full reason, source link and exit plan" right={<Link href="/console/stocks" className="text-[13px] font-semibold text-violet hover:underline">All stocks →</Link>} /></div>
      {!o ? <Skeleton className="h-36" /> : o.positions.length === 0 ? <Card><Empty icon="∅" title="Fully in cash" hint="No position is open. A quiet day is allowed: the pilot would rather skip than trade without a good reason." /></Card> :
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{o.positions.map((p: any, i: number) => { const t = bySymbol.get(p.symbol); return (
          <Card key={p.symbol} as="button" delay={i * 0.04} onClick={() => t && setSel(t.id)} className="p-5 hover:-translate-y-0.5">
            <div className="flex items-start justify-between"><div><div className="display text-2xl font-semibold">{p.symbol}</div><div className="text-[12px] text-faint">{p.qty} sh · avg {usd(p.entry)} · now {usd(p.price)}</div></div><div className={cx("num text-right text-xl font-semibold", tone(p.pl))}>{usd(p.pl, { sign: true })}<div className="text-[12px]">{pct(p.plPct)}</div></div></div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/25"><motion.div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (p.weight / 10) * 100)}%` }} transition={{ duration: 1 }} /></div>
            <div className="mt-1.5 flex justify-between text-[11.5px] text-faint"><span>{p.weight.toFixed(1)}% of portfolio (cap 10%)</span><span>{t ? `sell by ${t.deadline}` : ""}</span></div>
            {t && <div className="mt-3 line-clamp-2 text-[12.5px] text-dim">“{t.headline}”</div>}
          </Card>); })}</div>}

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card className="p-5" delay={0.1}><SectionTitle title="Realised P/L by trade" sub="Newest on the right" />
          {pnlItems.length ? <PnlBars items={pnlItems} onPick={setSel} /> : <Empty icon="…" title="No completed trades yet" hint="Closed trades appear here with their result." />}</Card>
        <Card className="p-5" delay={0.15}><SectionTitle title="Live activity" right={<Link href="/console/system" className="text-[13px] font-semibold text-violet hover:underline">Full audit log →</Link>} />
          <div className="max-h-[210px] space-y-2 overflow-y-auto pr-1">{(audit.data ?? []).slice(0, 14).map((a) => (
            <div key={a.id} className="flex gap-3 text-[12.5px]"><span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", a.level === "error" ? "bg-down" : a.level === "warn" ? "bg-amber" : "bg-cyan")} /><div><span className="text-dim">{a.message}</span><span className="ml-2 text-faint">{ago(a.ts)}</span></div></div>))}
            {!audit.data && <Skeleton className="h-24" />}{audit.data?.length === 0 && <p className="text-sm text-dim">Nothing yet.</p>}</div></Card>
      </div>
      <TradeDrawer id={sel} onClose={() => setSel(null)} onSymbol={(s) => router.push(`/console/stocks?s=${s}`)} />
    </>
  );
}
export default function Page() { return <Suspense><Overview /></Suspense>; }
