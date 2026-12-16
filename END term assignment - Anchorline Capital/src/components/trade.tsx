"use client";
import { motion } from "motion/react";
import { useState } from "react";
import { useLive } from "./hooks";
import { Chip, Drawer, ErrorNote, Skeleton, cx } from "./ui";
import { PriceChart } from "./charts";
import { day, label, pct, tone, usd, when } from "./format";

export function StatusChip({ t }: { t: { status: string; outcome?: string | null; pnl?: number | null } }) {
  if (t.status === "open") return <Chip kind="cyan">● open</Chip>;
  if (t.status === "pending") return <Chip kind="amber">working</Chip>;
  if (t.status === "cancelled") return <Chip>cancelled</Chip>;
  return (t.pnl ?? 0) >= 0 ? <Chip kind="up">closed · win</Chip> : <Chip kind="down">closed · loss</Chip>;
}

const EXIT_LABEL: Record<string, string> = { stop_loss: "Stop-loss hit", take_profit: "Take-profit hit", time_limit: "Three-day limit reached", pilot_end: "Pilot window ended", rule_change: "Emailed rule change", adverse_news: "Bearish news after entry", cap_breach: "10% cap safeguard", halted: "Kill-switch", closed: "Position closed" };

function ScoreBars({ t, signal }: { t: any; signal: any }) {
  const rows = [
    ["Expected impact", t.magnitude], ["Model confidence", t.confidence], ["Not yet priced in", t.pricedIn == null ? null : 1 - t.pricedIn],
    ["Freshness at order", signal?.freshness], ["Source credibility", signal?.credibility],
  ] as [string, number | null][];
  return (
    <div className="space-y-2.5">
      {rows.map(([l, v], i) => (
        <div key={l}><div className="mb-1 flex justify-between text-[12px]"><span className="text-dim">{l}</span><span className="num font-semibold">{v == null ? "—" : v.toFixed(2)}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-black/25"><motion.div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" initial={{ width: 0 }} animate={{ width: `${(v ?? 0) * 100}%` }} transition={{ duration: 0.9, delay: 0.1 * i }} /></div></div>))}
      <div className="flex items-center justify-between rounded-xl border border-violet/40 bg-violet/10 px-3 py-2"><span className="text-[12.5px] font-semibold">Combined score</span><span className="num text-lg font-semibold">{signal?.score?.toFixed(2) ?? t.score?.toFixed(2) ?? "—"}</span></div>
    </div>
  );
}

export function TradeDetail({ id, onSymbol }: { id: number; onSymbol?: (s: string) => void }) {
  const { data, error, loading } = useLive<any>(`/api/data/trade?id=${id}`, 20_000);
  const { data: sym } = useLive<any>(data ? `/api/data/symbol?s=${data.trade.symbol}` : null, 120_000);
  const [more, setMore] = useState(false);
  if (loading && !data) return <div className="space-y-4 p-6 pt-16"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /><Skeleton className="h-60" /></div>;
  if (error && !data) return <div className="p-6 pt-16"><ErrorNote error={error} /></div>;
  if (!data) return null;
  const { trade: t, news, signal, orders, audit, learning } = data;
  const lines = String(t.explanation).split("\n");
  const marks = [
    ...(t.entryAt && t.entryPrice ? [{ t: new Date(t.entryAt).getTime(), kind: "buy" as const, price: t.entryPrice }] : []),
    ...(t.exitAt && t.exitPrice ? [{ t: new Date(t.exitAt).getTime(), kind: "sell" as const, price: t.exitPrice }] : []),
  ];
  const steps = [
    { k: "Signal read", at: news?.publishedAt, done: true, note: news?.source },
    { k: "Order placed", at: t.createdAt, done: true, note: `limit ${usd(t.entryPrice ?? null)}` },
    { k: "Filled", at: t.entryAt, done: !!t.entryAt, note: t.entryPrice ? `${t.qty} @ ${usd(t.entryPrice)}` : "waiting" },
    { k: "Exit", at: t.exitAt, done: !!t.exitAt, note: t.exitReason ? EXIT_LABEL[t.exitReason] ?? label(t.exitReason) : `must exit by ${t.deadline ?? "—"}` },
  ];
  return (
    <div className="p-6 pt-14 md:p-8 md:pt-14">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => onSymbol?.(t.symbol)} className="display text-4xl font-semibold hover:text-violet">{t.symbol}</button>
        <StatusChip t={t} /><Chip>#{t.id}</Chip>{t.sector && <Chip>{t.sector}</Chip>}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-2">
        <div><div className="text-[11px] uppercase tracking-widest text-faint">Result</div><div className={cx("num text-3xl font-semibold", tone(t.pnl))}>{t.pnl == null ? "open" : usd(t.pnl, { sign: true })}</div>{t.pnlPct != null && <div className={cx("text-sm", tone(t.pnlPct))}>{pct(t.pnlPct)} {t.spyReturnPct != null && <span className="text-faint">· SPY {pct(t.spyReturnPct)}</span>}</div>}</div>
        <div><div className="text-[11px] uppercase tracking-widest text-faint">Size</div><div className="num text-xl font-semibold">{t.qty} sh</div><div className="text-sm text-dim">{t.weight ? `${t.weight.toFixed(1)}% of portfolio` : ""}</div></div>
        <div><div className="text-[11px] uppercase tracking-widest text-faint">Plan</div><div className="text-sm"><span className="down-text">stop {usd(t.stop)}</span> · <span className="up-text">target {usd(t.target)}</span></div><div className="text-sm text-dim">sell by {t.deadline ?? "—"}</div></div>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-black/10 p-4">
        <div className="mb-2 flex items-center justify-between"><h3 className="display text-sm font-semibold uppercase tracking-widest text-faint">Written justification</h3><Chip kind="cyan">auditable</Chip></div>
        <div className="space-y-2 text-[13.5px] leading-relaxed">
          {(more ? lines : lines.slice(0, 3)).map((l: string, i: number) => { const m = /^([A-Z]+):\s*(.*)$/.exec(l); return <p key={i}>{m ? <><b className="mr-1.5 text-violet">{m[1]}</b>{m[2]}</> : l}</p>; })}
        </div>
        {lines.length > 3 && <button onClick={() => setMore(!more)} className="mt-2 text-[12.5px] font-semibold text-violet hover:underline">{more ? "Show less" : `Show full reasoning (${lines.length - 3} more)`}</button>}
      </div>

      {news && (
        <div className="mt-4 rounded-2xl border border-line p-4">
          <div className="text-[11px] uppercase tracking-widest text-faint">News behind this trade · {news.source} · {when(news.publishedAt)}</div>
          <a href={news.url} target="_blank" rel="noreferrer" className="display mt-1.5 block text-lg font-semibold leading-snug hover:text-cyan">{news.title} <span className="text-cyan">↗</span></a>
          {signal?.quote && <blockquote className="mt-3 border-l-2 border-violet pl-3 text-[13px] italic text-dim">“{signal.quote}”<span className="ml-2 not-italic text-[11px] text-up">✓ verified verbatim in source</span></blockquote>}
          {news.analysis?.risk_flags?.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{news.analysis.risk_flags.map((f: string) => <Chip key={f} kind="amber">⚠ {f}</Chip>)}</div>}
        </div>)}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-line p-4"><h3 className="display mb-3 text-sm font-semibold uppercase tracking-widest text-faint">How the score was built</h3><ScoreBars t={t} signal={signal} /></div>
        <div className="rounded-2xl border border-line p-4"><h3 className="display mb-3 text-sm font-semibold uppercase tracking-widest text-faint">Lifecycle</h3>
          <ol className="relative space-y-4 pl-6 before:absolute before:left-[7px] before:top-1 before:h-[calc(100%-8px)] before:w-px before:bg-line-strong">
            {steps.map((s, i) => (<motion.li key={s.k} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="relative">
              <span className={cx("absolute -left-6 top-1 h-3.5 w-3.5 rounded-full border-2", s.done ? "border-cyan bg-cyan/40" : "border-line-strong bg-transparent")} />
              <div className="text-[13px] font-semibold">{s.k}</div><div className="text-[12px] text-dim">{s.at ? when(s.at) : "pending"} · {s.note}</div></motion.li>))}
          </ol>
          {t.exitNote && <p className="mt-3 rounded-lg bg-violet/10 p-2.5 text-[12.5px] text-dim">{t.exitNote}</p>}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line p-4">
        <h3 className="display mb-2 text-sm font-semibold uppercase tracking-widest text-faint">Price & fills (hourly, IEX)</h3>
        <PriceChart bars={(sym?.bars ?? []).map((b: any) => ({ t: b.t, c: b.c }))} marks={marks} />
      </div>

      {learning?.length > 0 && <div className="mt-4 rounded-2xl border border-up/30 bg-up/5 p-4"><h3 className="display mb-1 text-sm font-semibold uppercase tracking-widest text-up">What the system learned</h3>
        {learning.map((l: any, i: number) => <p key={i} className="text-[13px]">{l.source}: trust moved to <b className="num">{l.trust.toFixed(3)}</b> ({l.delta >= 0 ? "+" : ""}{l.delta.toFixed(3)}) — {l.note}</p>)}</div>}

      <details className="mt-4 rounded-2xl border border-line p-4"><summary className="cursor-pointer text-[13px] font-semibold">Audit trail & broker orders ({audit.length + orders.length})</summary>
        <div className="mt-3 space-y-1.5 text-[12.5px]">
          {audit.map((a: any, i: number) => <div key={i} className="flex gap-3"><span className="mono shrink-0 text-faint">{day(a.ts)} {when(a.ts).slice(7, 12)}</span><span>{a.message}</span></div>)}
          {orders.map((o: any, i: number) => <div key={i} className="flex gap-3"><span className="mono shrink-0 text-faint">order</span><span className="mono break-all">{o.action} · {o.id ?? "—"} · {o.ok ? "ok" : "failed"}</span></div>)}
        </div></details>
    </div>
  );
}

export function TradeDrawer({ id, onClose, onSymbol }: { id: number | null; onClose: () => void; onSymbol?: (s: string) => void }) {
  return <Drawer open={id != null} onClose={onClose} title="Trade detail" width={760}>{id != null && <TradeDetail id={id} onSymbol={onSymbol} />}</Drawer>;
}
