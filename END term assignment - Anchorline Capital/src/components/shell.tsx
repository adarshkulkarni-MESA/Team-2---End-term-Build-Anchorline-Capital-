"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLive, adminFetch } from "./hooks";
import { cx, Toast } from "./ui";
import { ago } from "./format";

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
        <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8b7bff" /><stop offset="1" stopColor="#29e0f0" /></linearGradient></defs>
        <rect x="1.5" y="1.5" width="37" height="37" rx="11" fill="url(#lg)" opacity=".16" stroke="url(#lg)" strokeWidth="1.5" />
        <path d="M20 8v17M13 25c0 4 3 7 7 7s7-3 7-7M14 14h12" stroke="url(#lg)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        <circle cx="20" cy="8" r="2.4" fill="#29e0f0" />
      </svg>
      <span className="display text-[17px] font-semibold leading-none tracking-tight">Anchorline<span className="block text-[10px] font-medium uppercase tracking-[.22em] text-faint">Capital · Pilot</span></span>
    </span>
  );
}

export function ThemeToggle() {
  const [t, setT] = useState("dark");
  useEffect(() => setT(document.documentElement.getAttribute("data-theme") ?? "dark"), []);
  return (
    <button aria-label="Toggle theme" className="grid h-9 w-9 place-items-center rounded-xl border border-line hover:bg-violet/15"
      onClick={() => { const n = t === "dark" ? "light" : "dark"; setT(n); document.documentElement.setAttribute("data-theme", n); try { localStorage.setItem("al-theme", n); } catch { /* ignore */ } }}>
      {t === "dark" ? "☾" : "☀"}
    </button>
  );
}

export function useClocks() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  const f = (tz: string) => now ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(now) : "--:--:--";
  return { et: f("America/New_York"), ist: f("Asia/Kolkata") };
}

export function StatusPill() {
  const { data, error } = useLive<any>("/api/data/overview", 20_000);
  const { et, ist } = useClocks();
  const alive = data?.heartbeat && Date.now() - new Date(data.heartbeat).getTime() < 15 * 60_000;
  const kind = error ? "off" : alive ? "" : "warn";
  const open = data?.market?.open;
  return (
    <div className="hidden items-center gap-4 text-[12px] md:flex">
      <span className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5"><i className={cx("live-dot", kind)} /><span className="font-semibold">{error ? "Offline" : alive ? "System live" : "Waiting for scheduler"}</span><span className="text-faint">{data?.heartbeat ? ago(data.heartbeat) : ""}</span></span>
      <span className={cx("chip", open ? "up" : "")}>{open == null ? "market —" : open ? "NYSE open" : "NYSE closed"}</span>
      <span className="mono text-faint">ET {et} · IST {ist}</span>
    </div>
  );
}

const NAV = [
  { href: "/console", label: "Overview", icon: "◈" },
  { href: "/console/stocks", label: "Stocks", icon: "▦" },
  { href: "/console/trades", label: "Trade ledger", icon: "≣" },
  { href: "/console/news", label: "News intelligence", icon: "✦" },
  { href: "/console/sources", label: "Source trust", icon: "◎" },
  { href: "/console/conditions", label: "Conditions & mail", icon: "✉" },
  { href: "/console/system", label: "System & cost", icon: "⚙" },
  { href: "/console/access", label: "Access", icon: "⚿" },
];

export function ConsoleShell({ children, name }: { children: ReactNode; name: string }) {
  const path = usePathname();
  const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } if (e.key === "Escape") setPalette(false); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  const signOut = async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); };
  const active = (h: string) => (h === "/console" ? path === h : path.startsWith(h));
  return (
    <div className="min-h-dvh md:pl-[248px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-[var(--panel-solid)]/70 p-4 backdrop-blur-xl md:flex">
        <Link href="/" className="mb-6 mt-1 px-2"><Logo /></Link>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={cx("relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors", active(n.href) ? "text-ink" : "text-dim hover:text-ink hover:bg-violet/10")}>
              {active(n.href) && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl border border-violet/40 bg-violet/15" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative w-5 text-center text-base text-violet">{n.icon}</span><span className="relative">{n.label}</span>
            </Link>))}
        </nav>
        <div className="mt-auto space-y-3">
          <button onClick={() => setPalette(true)} className="flex w-full items-center justify-between rounded-xl border border-line px-3 py-2 text-[12.5px] text-faint hover:border-violet/50">Search & commands <kbd className="mono rounded bg-black/25 px-1.5 py-0.5">⌘K</kbd></button>
          <div className="rounded-xl border border-line p-3 text-[12px]"><div className="font-semibold">{name}</div><div className="text-faint">Paper account only</div>
            <button onClick={signOut} className="mt-2 text-violet hover:underline">Sign out</button></div>
          <div className="px-1 text-[11px] text-faint">Built by Adarsh Kulkarni</div>
        </div>
      </aside>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-[var(--bg)]/70 px-4 py-3 backdrop-blur-xl md:px-8">
        <Link href="/" className="md:hidden"><Logo size={28} /></Link>
        <StatusPill />
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setPalette(true)} className="grid h-9 w-9 place-items-center rounded-xl border border-line md:hidden" aria-label="Search">⌕</button>
          <ThemeToggle />
          <button onClick={signOut} className="grid h-9 w-9 place-items-center rounded-xl border border-line md:hidden" aria-label="Sign out">⎋</button>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 pb-28 pt-6 md:px-8 md:pb-12">{children}</main>
      <nav className="fixed inset-x-3 bottom-3 z-30 flex justify-around rounded-2xl border border-line-strong bg-[var(--panel-solid)]/90 p-1.5 shadow-2xl backdrop-blur-xl md:hidden" aria-label="Primary">
        {NAV.slice(0, 6).map((n) => (
          <Link key={n.href} href={n.href} className={cx("flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold", active(n.href) ? "bg-violet/20 text-ink" : "text-faint")}>
            <span className="text-base">{n.icon}</span><span className="truncate">{n.label.split(" ")[0]}</span>
          </Link>))}
      </nav>
      <UnlockModal />
      <Palette open={palette} onClose={() => setPalette(false)} onToast={setToast} />
      <Toast msg={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function Palette({ open, onClose, onToast }: { open: boolean; onClose: () => void; onToast: (m: string) => void }) {
  const router = useRouter();
  const [qy, setQy] = useState("");
  const { data: syms } = useLive<any[]>(open ? "/api/data/symbols" : null, 60_000);
  const items = useMemo(() => {
    const base = [
      ...NAV.map((n) => ({ label: `Go to ${n.label}`, hint: "Navigate", run: () => router.push(n.href) })),
      { label: "Run a pipeline pass now", hint: "Action", run: async () => { onToast("Running pipeline…"); const r = await adminFetch("/api/admin/control", { action: "run" }); onToast(r.ok ? "Pipeline pass finished" : "Pipeline pass failed"); } },
      { label: "Send today’s report email now", hint: "Action", run: async () => { const r = await adminFetch("/api/admin/control", { action: "report" }); onToast((await r.json()).message ?? "Done"); } },
      ...(syms ?? []).map((s) => ({ label: `Open ${s.symbol}`, hint: `${s.trades} trade${s.trades === 1 ? "" : "s"}`, run: () => router.push(`/console/stocks?s=${s.symbol}`) })),
    ];
    const t = qy.trim().toLowerCase();
    return t ? base.filter((b) => b.label.toLowerCase().includes(t)) : base;
  }, [qy, syms, router, onToast]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] grid place-items-start justify-center bg-black/60 p-4 pt-[14vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className="card card-edge w-full max-w-xl" initial={{ y: -20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: -10, opacity: 0 }} onClick={(e) => e.stopPropagation()}>
            <input autoFocus className="w-full border-b border-line bg-transparent px-5 py-4 text-[15px] outline-none placeholder:text-faint" placeholder="Search pages, tickers, actions…" value={qy} onChange={(e) => setQy(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && items[0]) { items[0].run(); onClose(); setQy(""); } }} />
            <div className="max-h-[52vh] overflow-y-auto p-2">
              {items.length === 0 && <div className="p-6 text-center text-sm text-dim">No matches</div>}
              {items.slice(0, 40).map((it, i) => (
                <button key={i} onClick={() => { it.run(); onClose(); setQy(""); }} className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm hover:bg-violet/15">
                  <span>{it.label}</span><span className="text-[11px] text-faint">{it.hint}</span>
                </button>))}
            </div>
          </motion.div>
        </motion.div>)}
    </AnimatePresence>
  );
}

/** Asks for the control code when a protected action (kill-switch, rule edit, manual run) is attempted. */
function UnlockModal() {
  const [resolver, setResolver] = useState<((ok: boolean) => void) | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const h = (e: Event) => { setCode(""); setErr(null); setResolver(() => (e as CustomEvent).detail); };
    window.addEventListener("al:unlock", h); return () => window.removeEventListener("al:unlock", h);
  }, []);
  const close = (ok: boolean) => { resolver?.(ok); setResolver(null); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    const r = await fetch("/api/auth/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) close(true); else setErr(j.error ?? "Could not unlock");
  };
  return (
    <AnimatePresence>
      {resolver && (
        <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => close(false)}>
          <motion.form onSubmit={submit} onClick={(e) => e.stopPropagation()} initial={{ y: 20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }} className="card card-edge w-full max-w-[400px] p-6">
            <div className="text-xs font-semibold uppercase tracking-widest text-violet">Controls locked</div>
            <h3 className="display mt-1 text-xl font-semibold">Enter the control code</h3>
            <p className="mt-1 text-[13px] text-dim">Viewing is open to everyone. Actions that change the live pilot — kill-switch, rule edits, manual runs — need Karthik’s control code.</p>
            <input autoFocus className="input mt-4" type="password" placeholder="Control code" value={code} onChange={(e) => setCode(e.target.value)} required />
            {err && <div className="mt-3 rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down" role="alert">{err}</div>}
            <div className="mt-4 flex gap-2"><button type="button" className="btn flex-1" onClick={() => close(false)}>Cancel</button><button className="btn btn-primary flex-1" disabled={busy}>{busy ? "Checking…" : "Unlock"}</button></div>
          </motion.form>
        </motion.div>)}
    </AnimatePresence>
  );
}
