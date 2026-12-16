"use client";
import { motion } from "motion/react";
import { ago, pct, tone, usd } from "@/components/format";
import { useLive } from "@/components/hooks";
import { TrustChart } from "@/components/charts";
import { Card, Chip, Empty, ErrorNote, Ring, SectionTitle, Skeleton } from "@/components/ui";

export default function SourcesPage() {
  const { data, error } = useLive<any[]>("/api/data/sources", 20_000);
  return (
    <>
      <SectionTitle title="Source trust & learning" sub="Each news source starts with a prior. Every closed trade it triggered moves its score up or down, measured against SPY so a rising market doesn’t flatter anyone." />
      <ErrorNote error={error} />
      <Card className="mb-4 p-5 text-[13.5px] leading-relaxed text-dim"><b className="text-ink">How learning works.</b> Trust is the mean of a Beta distribution seeded from the prior (strength 6 observations). A win adds weight to “right”, a loss to “wrong”; bigger moves count more (0.5–2×). A new source barely moves; a source with a long record moves a lot. Score blends 65% learned trust with 35% the model’s read of the text itself.</Card>
      {!data ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56" />)}</div> : data.length === 0 ? <Card><Empty icon="◎" title="No sources yet" hint="Sources register on the first ingest pass." /></Card> :
        <div className="grid gap-4 md:grid-cols-2">{data.map((s, i) => (
          <Card key={s.id} delay={i * 0.05} className="p-5">
            <div className="flex items-start justify-between gap-3"><div><div className="display text-lg font-semibold">{s.name}</div><div className="mt-1 flex flex-wrap gap-1.5"><Chip>{s.kind}</Chip><Chip kind={s.fetchOk === false ? "down" : s.fetchOk ? "up" : "amber"}>{s.fetchOk === false ? "fetch failing" : s.fetchOk ? "fetching" : "not fetched yet"}</Chip></div></div>
              <Ring value={s.trust * 100} size={74} color={s.trust >= s.baseTrust ? "var(--up)" : "var(--down)"}><div><div className="num text-lg font-semibold leading-none">{s.trust.toFixed(2)}</div><div className="text-[9px] uppercase tracking-wider text-faint">trust</div></div></Ring></div>
            <div className="mt-4"><TrustChart history={s.history} base={s.baseTrust} /></div>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[12px]">{[["Prior", s.baseTrust.toFixed(2)], ["Trades", s.trades], ["W / L", `${s.wins} / ${s.losses}`], ["P/L", usd(s.pnl, { sign: true, dp: 0 })]].map(([l, v]) => <div key={l as string} className="rounded-xl border border-line py-2"><div className="text-faint">{l}</div><div className="num font-semibold">{v}</div></div>)}</div>
            <div className="mt-3 text-[12px] text-faint">{s.items} items seen · last item {ago(s.lastItemAt)} · last fetch {ago(s.lastFetchAt)}</div>
            {s.error && <div className="mt-2 rounded-lg border border-down/30 bg-down/10 p-2 text-[12px] text-down">{s.error}</div>}
            {s.history.length > 0 && <details className="mt-3 text-[12.5px]"><summary className="cursor-pointer font-semibold text-violet">Learning log ({s.history.length})</summary><ul className="mt-2 space-y-1">{[...s.history].reverse().map((h: any, j: number) => <li key={j} className="flex justify-between gap-3"><span className="text-dim">{h.note}</span><span className={tone(h.delta)}>{h.delta >= 0 ? "+" : ""}{h.delta?.toFixed(3)}</span></li>)}</ul></details>}
          </Card>))}</div>}
    </>
  );
}
