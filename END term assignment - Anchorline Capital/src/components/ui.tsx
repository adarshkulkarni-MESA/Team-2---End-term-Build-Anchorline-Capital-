"use client";
import { animate, AnimatePresence, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export function Card({ children, className, edge, delay = 0, onClick, as }: { children: ReactNode; className?: string; edge?: boolean; delay?: number; onClick?: () => void; as?: "button" }) {
  const onMove = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  const M: any = as === "button" ? motion.button : motion.div;
  return (
    <M onMouseMove={onMove} onClick={onClick} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay, ease: [0.2, 0.8, 0.2, 1] }}
      className={cx("card", edge && "card-edge", onClick && "cursor-pointer text-left", className)}>
      {children}
    </M>
  );
}

/** Animated number that counts to its target. */
export function Count({ value, format, className }: { value: number | null | undefined; format: (n: number) => string; className?: string }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [ready, setReady] = useState(false);
  useEffect(() => { if (value == null || !inView) return; const c = animate(mv, value, { duration: ready ? 0.7 : 1.4, ease: [0.2, 0.8, 0.2, 1] }); setReady(true); return () => c.stop(); }, [value, inView]); // eslint-disable-line
  if (value == null) return <span className={className}>—</span>;
  return <motion.span ref={ref} className={className}>{text}</motion.span>;
}

export function Skeleton({ className }: { className?: string }) { return <div className={cx("skeleton", className)} />; }

export function Chip({ children, kind }: { children: ReactNode; kind?: "up" | "down" | "amber" | "cyan" }) { return <span className={cx("chip", kind)}>{children}</span>; }

export function Segmented<T extends string>({ value, onChange, options, id }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[]; id: string }) {
  return (
    <div className="inline-flex rounded-xl border border-line p-1 bg-black/10 relative">
      {options.map((o) => (
        <button key={o.v} onClick={() => onChange(o.v)} className={cx("relative px-3 py-1.5 text-[12.5px] font-semibold rounded-lg transition-colors", value === o.v ? "text-ink" : "text-faint hover:text-dim")}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-violet/25 border border-violet/50" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Drawer({ open, onClose, children, title, width = 640 }: { open: boolean; onClose: () => void; children: ReactNode; title?: string; width?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) { window.addEventListener("keydown", k); document.body.style.overflow = "hidden"; }
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-label={title} className="fixed right-0 top-0 bottom-0 z-50 overflow-y-auto border-l border-line bg-[var(--panel-solid)] shadow-2xl"
            style={{ width: `min(${width}px, 100vw)` }} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", stiffness: 320, damping: 34 }}>
            <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full border border-line bg-black/20 hover:bg-violet/20">✕</button>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function Empty({ title, hint, icon = "◌" }: { title: string; hint?: ReactNode; icon?: string }) {
  return (
    <div className="grid place-items-center gap-2 px-6 py-14 text-center">
      <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 3.2 }} className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-violet/10 text-2xl text-violet">{icon}</motion.div>
      <div className="display text-lg font-semibold">{title}</div>
      {hint && <div className="max-w-md text-sm text-dim">{hint}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error?: Error }) {
  if (!error) return null;
  return <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-3 text-sm text-down">Couldn’t load this: {error.message}. Retrying automatically.</div>;
}

export function Ring({ value, size = 64, stroke = 7, color = "var(--violet)", children, max = 100 }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode; max?: number }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.min(1, Math.max(0, value / max));
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - f) }} transition={{ duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/** Horizontal meter showing usage against a limit. */
export function Meter({ label, value, limit, unit = "%", warnAt = 0.8, invert }: { label: string; value: number | null; limit: number; unit?: string; warnAt?: number; invert?: boolean }) {
  const f = value == null ? 0 : Math.min(1, value / limit);
  const bad = invert ? f < 1 - warnAt : f >= warnAt;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-[12.5px]">
        <span className="text-dim">{label}</span>
        <span className="num font-semibold">{value == null ? "—" : unit === "$" ? `$${value.toFixed(2)}` : `${value.toFixed(1)}${unit}`} <span className="text-faint font-normal">/ {invert ? "min " : "max "}{unit === "$" ? `$${limit}` : `${limit}${unit}`}</span></span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/25">
        <motion.div className="h-full rounded-full" style={{ background: bad ? "linear-gradient(90deg,var(--amber),var(--down))" : "linear-gradient(90deg,var(--violet),var(--cyan))" }}
          initial={{ width: 0 }} animate={{ width: `${f * 100}%` }} transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }} />
      </div>
    </div>
  );
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="display text-xl font-semibold">{title}</h2>{sub && <p className="mt-0.5 text-[13px] text-dim">{sub}</p>}</div>
      {right}
    </div>
  );
}

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.7, delay, ease: [0.2, 0.8, 0.2, 1] }}>{children}</motion.div>;
}

export function Toast({ msg, kind, onDone }: { msg: string | null; kind?: "ok" | "err"; onDone: () => void }) {
  useEffect(() => { if (!msg) return; const t = setTimeout(onDone, 4200); return () => clearTimeout(t); }, [msg, onDone]);
  return (
    <AnimatePresence>
      {msg && (
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
          className={cx("fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-2xl border px-5 py-3 text-sm font-semibold shadow-2xl backdrop-blur md:bottom-8", kind === "err" ? "border-down/50 bg-down/20 text-down" : "border-up/50 bg-up/15 text-up")}>
          {msg}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
