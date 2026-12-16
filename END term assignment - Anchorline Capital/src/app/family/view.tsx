"use client";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { EquityChart } from "@/components/charts";
import { ago, label, pct, tone, usd } from "@/components/format";
import { useLive } from "@/components/hooks";
import { Card, Chip, Count, Empty, ErrorNote, Skeleton, cx } from "@/components/ui";
import { ViewShell } from "@/components/viewshell";

const sentence = (e: any) => {
  const move = e.pnl == null ? "" : e.pnl >= 0 ? ` and made ${usd(e.pnl, { dp: 0 })} for your family` : ` and lost ${usd(-e.pnl, { dp: 0 })} for your family`;
  if (e.status === "closed") return `Sold ${e.symbol}${move}. Reason for the sale: ${label(e.reason)}.`;
  if (e.status === "open") return `Holding ${e.symbol}, bought after news: “${e.headline}”.`;
  return `Placed an order for ${e.symbol}.`;
};

export function Family({ name, id, isKarthik }: { name: string; id: number; isKarthik: boolean }) {
  const router = useRouter();
  const { data: f, error } = useLive<any>(`/api/data/family?id=${id}`, 10_000);
  const eq = useLive<any>("/api/data/equity?range=1W", 30_000);
  const pts = useMemo(() => f && eq.data ? eq.data.points.map((p: any) => ({ ...p, equity: p.equity * (f.family.sharePct / 100), spy: p.spy ? p.spy * (f.family.sharePct / 100) : undefined })) : [], [f, eq.data]);
  const up = (f?.pl ?? 0) >= 0;
  return (
    <ViewShell name={name} back={isKarthik ? { href: "/console", label: "← Console" } : undefined}>
      <ErrorNote error={error} />
      {isKarthik && <div className="mb-4 flex items-center gap-2 text-sm text-dim">Previewing as <select className="input !w-44 !py-1.5" value={id} onChange={(e) => router.push(`/family?id=${e.target.value}`)}>{Array.from({ length: 14 }, (_, i) => <option key={i} value={i + 1}>Family {String(i + 1).padStart(2, "0")}</option>)}</select></div>}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card card-edge relative p-7 md:p-10">
        <div className={cx("absolute -left-20 -top-24 h-64 w-64 rounded-full blur-[90px]", up ? "bg-up/20" : "bg-down/20")} />
        {!f ? <Skeleton className="h-40" /> : <>
          <p className="text-[12px] font-semibold uppercase tracking-[.25em] text-violet">{f.family.name} · your share of the pilot</p>
          <div className="mt-3 grid items-end gap-6 md:grid-cols-[1.4fr_1fr]">
            <div><div className="text-sm text-dim">Your family’s share is worth</div>
              <div className="num text-[clamp(2.8rem,8vw,5.4rem)] font-semibold leading-none">{f.value == null ? "—" : <Count value={f.value} format={(n) => usd(n, { dp: 0 })} />}</div>
              <div className={cx("mt-2 text-lg font-semibold", tone(f.pl))}>{f.pl == null ? "Waiting for the broker connection" : <>{usd(f.pl, { sign: true, dp: 0 })} <span className="font-normal text-dim">({pct(f.plPct)}) since the pilot began</span></>}</div></div>
            <div className="space-y-2 text-[14px]"><div className="flex justify-between border-b border-line pb-2"><span className="text-dim">Your slice of the pool</span><b>{f.family.sharePct.toFixed(1)}%</b></div><div className="flex justify-between border-b border-line pb-2"><span className="text-dim">Started with</span><b>{usd(f.contributed, { dp: 0 })}</b></div><div className="flex justify-between"><span className="text-dim">Today</span><b className={tone(f.dayPl)}>{f.dayPl == null ? "—" : usd(f.dayPl, { sign: true, dp: 0 })}</b></div></div></div></>}
      </motion.div>

      <div className="mt-4 grid gap-4 md:grid-cols-[1.3fr_1fr]">
        <Card className="p-5" delay={0.1}><h2 className="display mb-2 text-xl font-semibold">Your share this week</h2>{pts.length > 1 ? <EquityChart points={pts} base={(f?.contributed ?? 0)} height={260} markers={[]} /> : f ? <Empty title="History will appear here" hint="Once the account has been sampled twice." /> : <Skeleton className="h-[260px]" />}</Card>
        <Card className="p-5" delay={0.15}><h2 className="display text-xl font-semibold">Is our money safe?</h2>
          {!f ? <Skeleton className="mt-3 h-40" /> : <ul className="mt-3 space-y-3 text-[14px]">{[
            [f.safety.maxWeight <= f.safety.maxAllowed, `No single company is more than ${f.safety.maxAllowed}% of the pool`, `largest today ${f.safety.maxWeight.toFixed(1)}%`],
            [f.safety.cashPct == null || f.safety.cashPct >= f.safety.minCash, `At least ${f.safety.minCash}% always stays in cash`, f.safety.cashPct == null ? "" : `${f.safety.cashPct.toFixed(0)}% in cash now`],
            [true, `Every holding is sold within ${f.safety.holdLimit} trading days`, ""], [true, "Practice money only — a paper account, no real money", ""],
            [!f.safety.halted, f.safety.halted ? "Trading is halted by the investment head" : f.safety.paused ? "New purchases are paused by the investment head" : "The system is trading on its own, inside these rules", ""]].map(([ok, t, s]: any, i) => <li key={i} className="flex gap-3"><span className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]", ok ? "bg-up/20 text-up" : "bg-down/20 text-down")}>{ok ? "✓" : "!"}</span><span>{t}{s && <span className="block text-[12px] text-faint">{s}</span>}</span></li>)}</ul>}</Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-5" delay={0.2}><h2 className="display text-xl font-semibold">What we hold for you</h2>
          {!f ? <Skeleton className="mt-3 h-24" /> : f.holdings.length === 0 ? <p className="mt-3 text-dim">Everything is in cash right now.</p> : <ul className="mt-3 space-y-2">{f.holdings.map((h: any) => <li key={h.symbol} className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5"><div><b className="display text-lg">{h.symbol}</b><div className="text-[12px] text-faint">{usd(h.value, { dp: 0 })} · {h.weight.toFixed(1)}% of pool</div></div><span className={cx("num font-semibold", tone(h.pl))}>{usd(h.pl, { sign: true, dp: 0 })}</span></li>)}</ul>}</Card>
        <Card className="p-5" delay={0.25}><h2 className="display text-xl font-semibold">What happened lately, in plain words</h2>
          {!f ? <Skeleton className="mt-3 h-24" /> : f.events.length === 0 ? <p className="mt-3 text-dim">No trades yet. On quiet days the system does nothing, on purpose.</p> : <ol className="mt-3 max-h-[320px] space-y-3 overflow-y-auto pr-1">{f.events.map((e: any, i: number) => <li key={i} className="border-l-2 border-violet/50 pl-3 text-[13.5px]"><div className="text-[11.5px] text-faint">{ago(e.at)}</div>{sentence(e)}{e.url && <a href={e.url} target="_blank" rel="noreferrer" className="ml-1 text-cyan hover:underline">news ↗</a>}</li>)}</ol>}</Card>
      </div>
      <p className="mt-6 text-center text-[12px] text-faint">Your share is a proportional slice of one pooled paper portfolio. Practice money only; this is a learning exercise and not investment advice.</p>
    </ViewShell>
  );
}
