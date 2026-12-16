"use client";
import { useState } from "react";
import { ago, usd, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { Card, Chip, ErrorNote, Meter, SectionTitle, Segmented, Skeleton, Toast, cx } from "@/components/ui";

export default function System() {
  const health = useLive<any>("/api/data/health", 15_000);
  const costs = useLive<any>("/api/data/costs", 30_000);
  const [lvl, setLvl] = useState("all");
  const audit = useLive<any[]>(`/api/data/audit?level=${lvl}`, 15_000);
  const ov = useLive<any>("/api/data/overview", 15_000);
  const [toast, setToast] = useState<{ m: string; k: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (action: string, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(action);
    const r = await fetch("/api/admin/control", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    const j = await r.json().catch(() => ({}));
    setToast({ m: j.message ?? j.error ?? "Done", k: r.ok && j.ok !== false ? "ok" : "err" }); setBusy(null); health.refresh(); ov.refresh();
  };
  const h = health.data, c = costs.data, rules = ov.data?.rules;
  const maxDay = Math.max(0.0001, ...(c?.days ?? []).map((d: any) => d.usd));
  return (
    <>
      <SectionTitle title="System, cost & controls" sub="Is it running, what is it costing, and the buttons for the committee’s worst day." />
      <ErrorNote error={health.error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2"><h3 className="display mb-3 text-lg font-semibold">Integrations</h3>
          {!h ? <Skeleton className="h-40" /> : <div className="grid gap-2.5 sm:grid-cols-2">{[
            ["Database (Neon)", h.flags.database, "connected"], ["Broker (Alpaca paper)", h.alpaca.ok === null ? false : h.alpaca.ok, h.alpaca.message ?? "keys missing"],
            ["Paper-only lock", h.paperOnly, h.paperOnly ? "paper-api.alpaca.markets" : "NOT paper — refused"], ["AI reader", h.flags.llm, h.model ?? "keys missing — keyword fallback"],
            ["Mailbox (send + read)", h.flags.mail, h.lastMail ? `last send ${h.lastMail.status} ${ago(h.lastMail.at)}` : "credentials missing"], ["Scheduler heartbeat", h.healthy, h.heartbeatAgeSec == null ? "never ran" : `${Math.round(h.heartbeatAgeSec)}s ago`],
          ].map(([l, ok, d]: any) => <div key={l} className="flex items-center gap-3 rounded-xl border border-line p-3"><i className={cx("live-dot", !ok && "off")} /><div className="min-w-0"><div className="text-[13px] font-semibold">{l}</div><div className="truncate text-[12px] text-dim">{d}</div></div></div>)}</div>}
          {h && <><h4 className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-widest text-faint">News sources</h4><div className="grid gap-2 sm:grid-cols-2">{h.sources.map((s: any) => <div key={s.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px]"><i className={cx("live-dot", s.ok === false ? "off" : s.ok == null && "warn")} /><span className="min-w-0 flex-1 truncate">{s.name}</span><span className="text-faint">{s.ok === false ? "failing" : s.at ? ago(s.at) : "—"}</span></div>)}</div>
            {h.sources.some((s: any) => s.ok === false) && <p className="mt-2 text-[12px] text-amber">A failing source is simply skipped; the others continue. Errors are on the Source trust page.</p>}</>}
        </Card>
        <Card className="p-5"><h3 className="display mb-3 text-lg font-semibold">Controls</h3>
          <div className="space-y-2.5">
            <button className="btn w-full" disabled={!!busy} onClick={() => act("run")}>{busy === "run" ? "Running…" : "▶ Run a pipeline pass now"}</button>
            <button className="btn w-full" disabled={!!busy} onClick={() => act("report", "Send the daily report email to the committee address now?")}>✉ Send today’s report now</button>
            {rules?.entries_enabled && !rules?.halted ? <button className="btn w-full" disabled={!!busy} onClick={() => act("pause")}>⏸ Pause new entries</button> : <button className="btn btn-primary w-full" disabled={!!busy} onClick={() => act("resume")}>⏵ Resume trading</button>}
            <button className="btn btn-danger w-full" disabled={!!busy} onClick={() => act("halt", "KILL-SWITCH: halt trading and sell every open position at market. Continue?")}>⏻ Halt & sell everything</button></div>
          <p className="mt-3 text-[12px] text-faint">Same actions are available by email: PAUSE, RESUME, STOP.</p>
          {h?.jobs && <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-[12px]">{h.jobs.filter((j: any) => j.name !== "imap").map((j: any) => <div key={j.name} className="flex justify-between gap-2"><span className="text-dim">{j.name.replace("lease:", "")}</span><span className={j.ok === false ? "down-text" : "text-faint"}>{j.lastFinished ? ago(j.lastFinished) : "never"}{j.ok === false ? " · failed" : ""} · {j.runs} runs</span></div>)}</div>}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-5"><h3 className="display mb-1 text-lg font-semibold">Cost of running the system, per day</h3><p className="mb-4 text-[12.5px] text-dim">AI model spend is measured from real token usage × the configured price. Hosting, database and scheduler run on free tiers and are not metered.</p>
          {!c ? <Skeleton className="h-40" /> : c.days.length === 0 ? <p className="text-sm text-dim">No model calls yet today. {c.model}</p> : <div className="space-y-2">{c.days.slice(0, 8).map((d: any) => <div key={d.day}><div className="flex justify-between text-[12.5px]"><span className="text-dim">{d.day} · {d.calls} calls · {(d.tokensIn + d.tokensOut).toLocaleString()} tokens</span><b className="num">{usd(d.usd, { dp: 4 })}</b></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-black/25"><div className="h-full rounded-full bg-gradient-to-r from-violet to-cyan" style={{ width: `${(d.usd / maxDay) * 100}%` }} /></div></div>)}</div>}
          {c && <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[12px]">{[["Total to date", usd(c.total, { dp: 4 })], ["Per trade", c.perTrade == null ? "—" : usd(c.perTrade, { dp: 4 })], ["Daily budget", usd(c.budget, { dp: 0 })]].map(([l, v]) => <div key={l} className="rounded-xl border border-line py-2"><div className="text-faint">{l}</div><div className="num text-[15px] font-semibold">{v}</div></div>)}</div>}
          {c && <div className="mt-3 flex flex-wrap gap-1.5">{c.infra.map((i: any) => <Chip key={i.name}>{i.name}: $0 · {i.note}</Chip>)}</div>}
        </Card>
        <Card className="space-y-4 p-5"><h3 className="display text-lg font-semibold">Safety posture</h3>
          <Meter label="Largest position" value={ov.data?.account ? ov.data.maxWeight : null} limit={10} />
          <Meter label="Cash reserve" value={ov.data?.account ? ov.data.account.cashPct : null} limit={rules?.min_cash_pct ?? 15} invert warnAt={0.9} />
          <Meter label="Model spend today" value={c?.days?.[0] && c.days[0].day === new Date().toISOString().slice(0, 10) ? c.days[0].usd : 0} limit={c?.budget ?? 5} unit="$" />
          <ul className="space-y-1.5 text-[12.5px] text-dim"><li>✓ Orders only to Alpaca’s paper endpoint (startup guard)</li><li>✓ Every order carries news link + written reason</li><li>✓ Bracket stop on every position; sell-by date enforced</li><li>✓ Unfilled entries cancelled after 10 minutes</li></ul></Card>
      </div>

      <Card className="mt-4 p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="display text-lg font-semibold">Audit trail</h3><Segmented id="lv" value={lvl} onChange={setLvl} options={[{ v: "all", label: "All" }, { v: "info", label: "Info" }, { v: "warn", label: "Warnings" }, { v: "error", label: "Errors" }]} /></div>
        <div className="max-h-[420px] overflow-y-auto"><table className="tbl"><tbody>{(audit.data ?? []).map((a) => <tr key={a.id} className="!cursor-default"><td className="mono w-[130px] text-faint">{when(a.ts)}</td><td className="w-[90px]"><Chip kind={a.level === "error" ? "down" : a.level === "warn" ? "amber" : undefined}>{a.kind}</Chip></td><td className="text-dim">{a.message}</td></tr>)}{audit.data?.length === 0 && <tr><td className="text-dim">No entries.</td></tr>}</tbody></table></div></Card>
      <Toast msg={toast?.m ?? null} kind={toast?.k} onDone={() => setToast(null)} />
    </>
  );
}
