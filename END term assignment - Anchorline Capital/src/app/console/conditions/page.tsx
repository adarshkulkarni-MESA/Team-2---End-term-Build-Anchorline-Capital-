"use client";
import { useState } from "react";
import { ago, label, when } from "@/components/format";
import { useLive } from "@/components/hooks";
import { Card, Chip, Empty, ErrorNote, SectionTitle, Skeleton, Toast, cx } from "@/components/ui";

const EDITABLE: { key: string; unit?: string; kind: "num" | "bool" | "list"; hard?: string }[] = [
  { key: "max_position_pct", unit: "%", kind: "num", hard: "≤ 10 (pilot limit)" }, { key: "min_cash_pct", unit: "%", kind: "num", hard: "≥ 5 (pilot limit)" },
  { key: "max_hold_days", unit: "days", kind: "num", hard: "≤ 3 (pilot limit)" }, { key: "max_open_positions", kind: "num" }, { key: "max_entries_per_day", kind: "num" },
  { key: "min_score", kind: "num" }, { key: "min_confidence", kind: "num" }, { key: "stop_loss_pct", unit: "%", kind: "num" }, { key: "take_profit_pct", unit: "%", kind: "num" },
  { key: "daily_loss_limit_pct", unit: "%", kind: "num" }, { key: "entries_enabled", kind: "bool" },
  { key: "excluded_symbols", kind: "list" }, { key: "excluded_sectors", kind: "list" }, { key: "allowed_sectors", kind: "list" },
];
const LABELS: Record<string, string> = { max_position_pct: "Max position size", min_cash_pct: "Minimum cash reserve", max_hold_days: "Max holding period", max_open_positions: "Max open positions", max_entries_per_day: "Max new entries / day", min_score: "Min signal score", min_confidence: "Min model confidence", stop_loss_pct: "Stop-loss", take_profit_pct: "Take-profit", daily_loss_limit_pct: "Daily loss limit", entries_enabled: "New entries enabled", excluded_symbols: "Excluded tickers", excluded_sectors: "Excluded sectors", allowed_sectors: "Only trade sectors (empty = all)" };

function Row({ e, value, onSave }: { e: (typeof EDITABLE)[number]; value: any; onSave: (key: string, action: string, v: any) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState("");
  const save = async () => { await onSave(e.key, e.kind === "list" ? "set" : "set", e.kind === "list" ? v.split(/[,\s]+/).filter(Boolean) : e.kind === "bool" ? v === "true" : Number(v)); setEdit(false); };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
      <div><div className="text-[13.5px] font-semibold">{LABELS[e.key]}</div>{e.hard && <div className="text-[11.5px] text-amber">{e.hard}</div>}</div>
      <div className="flex items-center gap-2">
        {!edit ? <><span className="num rounded-lg border border-line bg-black/15 px-3 py-1.5 text-[14px] font-semibold">{e.kind === "bool" ? (value ? "on" : "off") : e.kind === "list" ? (value.length ? value.join(", ") : "none") : `${value}${e.unit ? " " + e.unit : ""}`}</span>
          <button className="btn !px-3 !py-1.5" onClick={() => { setV(e.kind === "list" ? value.join(", ") : String(value)); setEdit(true); }}>Edit</button></> :
          <>{e.kind === "bool" ? <select className="input !w-28 !py-1.5" value={v} onChange={(x) => setV(x.target.value)}><option value="true">on</option><option value="false">off</option></select> : <input autoFocus className="input !w-44 !py-1.5" value={v} onChange={(x) => setV(x.target.value)} onKeyDown={(x) => x.key === "Enter" && save()} placeholder={e.kind === "list" ? "AAPL, energy…" : ""} />}
            <button className="btn btn-primary !px-3 !py-1.5" onClick={save}>Apply</button><button className="btn !px-3 !py-1.5" onClick={() => setEdit(false)}>Cancel</button></>}
      </div>
    </div>
  );
}

export default function Conditions() {
  const { data, error, refresh } = useLive<any>("/api/data/rules", 15_000);
  const [toast, setToast] = useState<{ m: string; k: "ok" | "err" } | null>(null);
  const save = async (param: string, action: string, value: any) => {
    const r = await fetch("/api/admin/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ param, action, value }) });
    const j = await r.json();
    const o = j.outcomes?.[0];
    setToast(o ? { m: o.status === "applied" ? "Applied — effective immediately" : o.reason, k: o.status === "applied" ? "ok" : "err" } : { m: j.error ?? "Failed", k: "err" });
    refresh();
  };
  return (
    <>
      <SectionTitle title="Conditions & email loop" sub="The pilot’s live rules. Karthik can change them by email or here; both go through the same validation and the same hard limits." />
      <ErrorNote error={error} />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between"><h3 className="display text-lg font-semibold">Current conditions</h3>{data && <Chip kind={data.rules.halted ? "down" : data.rules.entries_enabled ? "up" : "amber"}>{data.rules.halted ? "halted" : data.rules.entries_enabled ? "trading" : "paused"}</Chip>}</div>
          {!data ? <Skeleton className="h-96" /> : EDITABLE.map((e) => <Row key={e.key} e={e} value={data.rules[e.key]} onSave={save} />)}
          {data && <p className="mt-3 text-[12px] text-faint">Hard limits that no email or edit can loosen: {data.hard.maxPositionPct}% per stock · {data.hard.maxHoldTradingDays} trading days · {data.hard.minCashPctFloor}% cash floor.</p>}
        </Card>
        <div className="space-y-4">
          <Card className="p-5"><h3 className="display text-lg font-semibold">Email channel</h3>
            {!data ? <Skeleton className="mt-3 h-24" /> : <dl className="mt-3 space-y-2 text-[13.5px]">
              <div className="flex justify-between gap-3"><dt className="text-dim">System mailbox</dt><dd className="font-semibold">{data.mailbox ?? <span className="text-amber">not connected</span>}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-dim">Daily report goes to</dt><dd className="font-semibold">{data.reportTo}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-dim">Changes accepted only from</dt><dd className="font-semibold">{data.authorizedSender}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-dim">Authentication</dt><dd className="font-semibold">SPF / DKIM must pass</dd></div></dl>}
            <div className="mt-4 rounded-xl border border-line bg-black/10 p-3 text-[12.5px] text-dim"><b className="text-ink">Try emailing:</b> “Reduce the max position to 5%” · “Avoid energy stocks” · “Hold for at most 2 days” · “Exclude TSLA” · PAUSE · RESUME · STOP</div></Card>
          <Card className="p-5"><h3 className="display mb-3 text-lg font-semibold">Change log</h3>
            <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">{!data ? <Skeleton className="h-24" /> : data.changes.length === 0 ? <p className="text-sm text-dim">No changes yet. The original brief’s conditions are in force.</p> : data.changes.map((c: any) => (
              <div key={c.id} className="rounded-xl border border-line p-3 text-[12.5px]"><div className="flex items-center justify-between"><b>{c.param}</b><Chip kind={c.status === "applied" ? "up" : "down"}>{c.status}</Chip></div><div className="mt-1 text-dim">{JSON.stringify(c.old)} → {JSON.stringify(c.next)}</div><div className="text-faint">{c.reason} · {ago(c.at)}</div></div>))}</div></Card>
        </div>
      </div>
      <Card className="mt-4 p-5"><h3 className="display mb-3 text-lg font-semibold">Mail log</h3>
        {!data ? <Skeleton className="h-32" /> : data.emails.length === 0 ? <Empty icon="✉" title="No email yet" hint="Inbound instructions and outbound reports are recorded here." /> :
          <div className="space-y-2">{data.emails.map((m: any) => (
            <details key={m.id} className="rounded-xl border border-line p-3 text-[13px]"><summary className="flex cursor-pointer flex-wrap items-center gap-2"><Chip kind={m.dir === "in" ? "cyan" : undefined}>{m.dir === "in" ? "← in" : "→ out"}</Chip><b className="min-w-0 flex-1 truncate">{m.subject}</b><Chip kind={m.status === "failed" || m.status === "error" ? "down" : m.status === "ignored" ? "amber" : "up"}>{m.status}</Chip><span className="text-faint">{ago(m.at)}</span></summary>
              <div className="mt-2 text-dim"><div className="text-[12px] text-faint">{m.from} → {m.to} {m.dir === "in" && (m.authenticated ? "· authenticated ✓" : "· not authenticated ✗")}</div>{m.intent && <div className="mt-1">Read as: {m.intent}</div>}{m.error && <div className="mt-1 text-down">{m.error}</div>}<pre className="mt-2 whitespace-pre-wrap font-sans text-[12.5px]">{m.body}</pre></div></details>))}</div>}</Card>
      <Toast msg={toast?.m ?? null} kind={toast?.k} onDone={() => setToast(null)} />
    </>
  );
}
