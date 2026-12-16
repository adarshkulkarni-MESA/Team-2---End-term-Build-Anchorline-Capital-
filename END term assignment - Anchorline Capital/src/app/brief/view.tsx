"use client";
import { motion } from "motion/react";
import { EquityChart } from "@/components/charts";
import { pct, tone, usd } from "@/components/format";
import { useLive } from "@/components/hooks";
import { Card, Chip, Count, Empty, ErrorNote, Ring, Skeleton, cx } from "@/components/ui";
import { ViewShell } from "@/components/viewshell";

export function Brief({ name, isKarthik }: { name: string; isKarthik: boolean }) {
  const ov = useLive<any>("/api/data/overview", 10_000);
  const eq = useLive<any>("/api/data/equity?range=1W", 30_000);
  const o = ov.data, a = o?.account;
  const up = (a?.totalPl ?? 0) >= 0;
  const ahead = a && o?.spyPct != null ? a.totalPlPct - o.spyPct : null;
  return (
    <ViewShell name={name} back={isKarthik ? { href: "/console", label: "← Console" } : undefined}>
      <ErrorNote error={ov.error} />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card card-edge relative p-8 md:p-12">
        <div className={cx("absolute -right-24 -top-24 h-72 w-72 rounded-full blur-[90px]", up ? "bg-up/25" : "bg-down/25")} />
        <p className="text-[12px] font-semibold uppercase tracking-[.25em] text-violet">Mr Anand · the short answer</p>
        {!o ? <Skeleton className="mt-4 h-24" /> : !a ? <div className="mt-4"><h1 className="display text-4xl font-semibold">Waiting for the broker connection</h1><p className="mt-2 max-w-lg text-dim">The paper account isn’t connected yet, so there is nothing true to report. Nothing on this page is simulated.</p></div> : <>
          <h1 className="display mt-3 text-[clamp(2.4rem,6vw,4.4rem)] font-semibold leading-none"><span className="text-dim">We are </span><span className={up ? "up-text" : "down-text"}>{up ? "up" : "down"}</span></h1>
          <div className={cx("num mt-4 text-[clamp(3rem,9vw,6.5rem)] font-semibold leading-none", tone(a.totalPl))}><Count value={a.totalPl} format={(n) => usd(n, { sign: true, dp: 0 })} /></div>
          <p className="mt-3 text-lg text-dim"><b className={tone(a.totalPlPct)}>{pct(a.totalPlPct)}</b> on the $100,000 pilot money · now worth <b className="text-ink">{usd(a.equity, { dp: 0 })}</b></p></>}
      </motion.div>

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        {[
          ["Versus the market", ahead == null ? "—" : <span className={tone(ahead)}>{pct(ahead)}</span>, o?.spyPct == null ? "SPY comparison starts after the first snapshot" : `SPY is ${pct(o.spyPct)} over the same time`],
          ["Today", a ? <span className={tone(a.dayPl)}>{usd(a.dayPl, { sign: true, dp: 0 })}</span> : "—", a ? pct(a.dayPlPct) : ""],
          ["Cash kept safe", a ? `${a.cashPct.toFixed(0)}%` : "—", a ? `${usd(a.cash, { dp: 0 })} not at risk` : ""],
          ["Trades finished", o ? `${o.stats.completed}` : "—", o ? `of 20 needed · win rate ${o.stats.winRate == null ? "—" : o.stats.winRate.toFixed(0) + "%"}` : ""],
        ].map(([l, v, s], i) => <Card key={i} delay={0.08 * i} className="p-5"><div className="text-[11px] uppercase tracking-widest text-faint">{l}</div><div className="num mt-1 text-[28px] font-semibold">{v}</div><div className="text-[12px] text-dim">{s}</div></Card>)}
      </div>

      <Card className="mt-4 p-5" delay={0.2}><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="display text-xl font-semibold">How the pot has moved this week</h2><Chip kind="cyan">dashed line: the market (SPY)</Chip></div>
        {eq.data && eq.data.points.length > 1 ? <EquityChart points={eq.data.points} markers={[]} base={eq.data.base} height={280} /> : eq.data ? <Empty title="No history yet" hint="The line appears once the account has been sampled." /> : <Skeleton className="h-[280px]" />}</Card>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-5" delay={0.25}><h3 className="display text-lg font-semibold">What we own right now</h3>
          {!o ? <Skeleton className="mt-3 h-24" /> : o.positions.length === 0 ? <p className="mt-3 text-dim">Nothing — fully in cash. The pilot prefers no trade to a trade without a good reason.</p> : <ul className="mt-3 space-y-2">{o.positions.map((p: any) => <li key={p.symbol} className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5"><span className="display text-lg font-semibold">{p.symbol}</span><span className="text-[12.5px] text-faint">{p.weight.toFixed(1)}% of the pot</span><span className={cx("num font-semibold", tone(p.pl))}>{usd(p.pl, { sign: true, dp: 0 })}</span></li>)}</ul>}</Card>
        <Card className="p-5" delay={0.3}><h3 className="display text-lg font-semibold">Are the safety rules holding?</h3>
          {!o ? <Skeleton className="mt-3 h-24" /> : <ul className="mt-3 space-y-2.5 text-[14px]">
            {[[!o.account || o.maxWeight <= 10, `No single stock above 10% (largest: ${o.account ? o.maxWeight.toFixed(1) : "—"}%)`], [!o.account || o.account.cashPct >= o.rules.min_cash_pct, `Cash never below the ${o.rules.min_cash_pct}% reserve`], [true, "Every position is sold within three trading days"], [!o.rules.halted, o.rules.halted ? "System is halted by the kill-switch" : "System is running on its own"]].map(([ok, t]: any, i) => <li key={i} className="flex gap-3"><span className={ok ? "up-text" : "down-text"}>{ok ? "✓" : "✗"}</span>{t}</li>)}</ul>}
          <p className="mt-4 text-[12px] text-faint">Paper-trading account: prices are real, the money is not. Nothing here is investment advice.</p></Card>
      </div>
    </ViewShell>
  );
}
