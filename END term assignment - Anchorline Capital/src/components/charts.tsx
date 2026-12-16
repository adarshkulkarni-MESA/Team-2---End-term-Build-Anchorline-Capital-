"use client";
import { motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usd, pct, when } from "./format";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Monotone-ish smooth path through points. */
function smooth(pts: [number, number][]): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

export interface EquityPoint { t: number; equity: number; spy?: number }
export interface Marker { t: number; kind: "buy" | "sell"; symbol: string; trade: number; pnl?: number }

export function EquityChart({ points, markers = [], base, height = 320, onMarker, showSpy = true }: { points: EquityPoint[]; markers?: Marker[]; base: number; height?: number; onMarker?: (m: Marker) => void; showSpy?: boolean }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 70, r: 16, t: 16, b: 28 };
  const iw = w - pad.l - pad.r, ih = height - pad.t - pad.b;
  const calc = useMemo(() => {
    if (points.length < 2) return null;
    const vals = points.flatMap((p) => [p.equity, ...(showSpy && p.spy ? [p.spy] : [])]).concat([base]);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const padv = (hi - lo || base * 0.002) * 0.15; lo -= padv; hi += padv;
    const x = (i: number) => pad.l + (i / (points.length - 1)) * iw;
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * ih;
    const eq = points.map((p, i) => [x(i), y(p.equity)] as [number, number]);
    const spy = showSpy ? points.map((p, i) => (p.spy ? ([x(i), y(p.spy)] as [number, number]) : null)).filter(Boolean) as [number, number][] : [];
    const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * i) / 4);
    return { x, y, eq, spy, lo, hi, ticks };
  }, [points, base, iw, ih, showSpy]); // eslint-disable-line
  if (!calc) return <div ref={ref} style={{ height }} className="grid place-items-center text-sm text-dim">Not enough history yet. The curve appears once the account has been sampled twice.</div>;
  const last = points[points.length - 1];
  const up = last.equity >= base;
  const col = up ? "var(--up)" : "var(--down)";
  const line = smooth(calc.eq);
  const area = `${line} L${calc.eq[calc.eq.length - 1][0]},${pad.t + ih} L${calc.eq[0][0]},${pad.t + ih} Z`;
  const hp = hover != null ? points[hover] : null;
  const mkAt = (t: number) => { let bi = 0, bd = Infinity; points.forEach((p, i) => { const d = Math.abs(p.t - t); if (d < bd) { bd = d; bi = i; } }); return bi; };
  const nLabels = Math.max(2, Math.min(5, Math.floor(w / 150)));
  const xl = Array.from({ length: nLabels }, (_, k) => Math.round((k / (nLabels - 1)) * (points.length - 1)));
  const spanMs = points.length > 1 ? points[points.length - 1].t - points[0].t : 0;
  const xfmt = (t: number) => {
    const d = new Date(t);
    const o = { timeZone: "America/New_York" } as const;
    return spanMs < 36 * 3600_000
      ? new Intl.DateTimeFormat("en-US", { ...o, hour: "2-digit", minute: "2-digit", hour12: false }).format(d)
      : new Intl.DateTimeFormat("en-US", { ...o, month: "short", day: "numeric", hour: "2-digit", hour12: false }).format(d).replace(/, /, " ") + "h";
  };
  return (
    <div ref={ref} className="relative select-none" style={{ height }}>
      <svg width={w} height={height} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const f = (e.clientX - r.left - pad.l) / iw; setHover(Math.min(points.length - 1, Math.max(0, Math.round(f * (points.length - 1))))); }} onPointerLeave={() => setHover(null)} role="img" aria-label="Portfolio value over time">
        <defs>
          <linearGradient id={`a${gid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".38" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient>
          <filter id={`g${gid}`}><feGaussianBlur stdDeviation="4" /></filter>
        </defs>
        {calc.ticks.map((t, i) => (<g key={i}><line x1={pad.l} x2={w - pad.r} y1={calc.y(t)} y2={calc.y(t)} stroke="var(--line)" strokeDasharray="3 5" /><text x={pad.l - 8} y={calc.y(t) + 4} textAnchor="end" fontSize="10.5" fill="var(--ink-faint)" className="mono">{usd(t, { dp: 0 })}</text></g>))}
        <line x1={pad.l} x2={w - pad.r} y1={calc.y(base)} y2={calc.y(base)} stroke="var(--amber)" strokeOpacity=".55" strokeDasharray="6 5" />
        <text x={w - pad.r} y={calc.y(base) - 6} textAnchor="end" fontSize="10" fill="var(--amber)">start {usd(base, { dp: 0 })}</text>
        {xl.map((i) => (<text key={i} x={calc.x(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize="10.5" fill="var(--ink-faint)" className="mono">{xfmt(points[i].t)}</text>))}
        <motion.path d={area} fill={`url(#a${gid})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 0.4 }} />
        {calc.spy.length > 1 && <motion.path d={smooth(calc.spy)} fill="none" stroke="var(--cyan)" strokeWidth="1.6" strokeDasharray="4 4" strokeOpacity=".85" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6 }} />}
        <motion.path d={line} fill="none" stroke={col} strokeWidth="6" strokeOpacity=".4" filter={`url(#g${gid})`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: "easeOut" }} />
        <motion.path d={line} fill="none" stroke={col} strokeWidth="2.4" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: "easeOut" }} />
        {markers.map((m, i) => { const idx = mkAt(m.t); const [mx, my] = calc.eq[idx]; const buy = m.kind === "buy"; return (
          <g key={i} onClick={() => onMarker?.(m)} className="cursor-pointer" role="button" aria-label={`${m.kind} ${m.symbol}`}>
            <circle cx={mx} cy={my} r="11" fill="transparent" />
            <motion.path d={buy ? `M${mx},${my - 7} l5.5,10 h-11 z` : `M${mx},${my + 7} l5.5,-10 h-11 z`} fill={buy ? "var(--cyan)" : (m.pnl ?? 0) >= 0 ? "var(--up)" : "var(--down)"} stroke="var(--bg)" strokeWidth="1.2" initial={{ scale: 0 }} animate={{ scale: 1 }} style={{ transformOrigin: `${mx}px ${my}px` }} transition={{ delay: 1.2 + i * 0.03, type: "spring" }} />
          </g>); })}
        {hp && hover != null && (<g pointerEvents="none">
          <line x1={calc.x(hover)} x2={calc.x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-faint)" strokeDasharray="3 3" />
          <circle cx={calc.x(hover)} cy={calc.y(hp.equity)} r="5.5" fill={col} stroke="var(--bg)" strokeWidth="2" />
        </g>)}
        <circle cx={calc.eq[calc.eq.length - 1][0]} cy={calc.eq[calc.eq.length - 1][1]} r="4" fill={col}><animate attributeName="r" values="4;8;4" dur="2s" repeatCount="indefinite" /><animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite" /></circle>
      </svg>
      {hp && hover != null && (
        <div className="pointer-events-none absolute z-10 rounded-xl border border-line-strong bg-[var(--panel-solid)]/95 px-3 py-2 text-[12px] shadow-xl backdrop-blur" style={{ left: Math.min(w - 190, Math.max(8, calc.x(hover) + 12)), top: 8 }}>
          <div className="text-faint">{when(new Date(hp.t).toISOString(), "ET")}</div>
          <div className="num text-base font-semibold">{usd(hp.equity)}</div>
          <div className={hp.equity >= base ? "up-text" : "down-text"}>{usd(hp.equity - base, { sign: true })} · {pct(((hp.equity - base) / base) * 100)}</div>
          {hp.spy && showSpy && <div className="text-cyan">SPY-equivalent {usd(hp.spy, { dp: 0 })}</div>}
        </div>)}
    </div>
  );
}

export function Donut({ items, size = 190, centre }: { items: { label: string; value: number; color: string }[]; size?: number; centre?: { top: string; bottom: string } }) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = size / 2 - 14, c = 2 * Math.PI * r;
  const [hi, setHi] = useState<number | null>(null);
  let acc = 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="18" />
        {items.map((it, i) => { const len = (it.value / total) * c; const off = acc; acc += len; return (
          <motion.circle key={it.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={it.color} strokeWidth={hi === i ? 24 : 18} strokeDasharray={`${Math.max(0, len - 3)} ${c}`} strokeDashoffset={-off} strokeLinecap="butt"
            onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} initial={{ opacity: 0 }} animate={{ opacity: hi == null || hi === i ? 1 : 0.35 }} transition={{ delay: i * 0.06 }} style={{ cursor: "pointer", transition: "stroke-width .2s" }} />); })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div><div className="num text-2xl font-semibold">{hi != null ? `${((items[hi].value / total) * 100).toFixed(1)}%` : centre?.top}</div><div className="text-[11.5px] text-dim">{hi != null ? items[hi].label : centre?.bottom}</div></div>
      </div>
    </div>
  );
}

/** Diverging bars of realised P/L per trade, newest on the right. */
export function PnlBars({ items, onPick }: { items: { id: number; symbol: string; pnl: number }[]; onPick?: (id: number) => void }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const h = 150, mid = h / 2;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.pnl)));
  const bw = Math.max(6, Math.min(34, (w - 20) / Math.max(items.length, 1) - 6));
  const [hv, setHv] = useState<number | null>(null);
  return (
    <div ref={ref} className="relative" style={{ height: h }}>
      <svg width={w} height={h}>
        <line x1="0" x2={w} y1={mid} y2={mid} stroke="var(--line-strong)" />
        {items.map((it, i) => { const x = 10 + i * (bw + 6); const bh = (Math.abs(it.pnl) / max) * (mid - 14); const up = it.pnl >= 0; return (
          <g key={it.id} onMouseEnter={() => setHv(i)} onMouseLeave={() => setHv(null)} onClick={() => onPick?.(it.id)} className="cursor-pointer">
            <motion.rect x={x} width={bw} rx="4" fill={up ? "var(--up)" : "var(--down)"} opacity={hv == null || hv === i ? 1 : 0.4}
              initial={{ y: mid, height: 0 }} animate={{ y: up ? mid - bh : mid, height: Math.max(2, bh) }} transition={{ delay: i * 0.03, duration: 0.6 }} />
            <text x={x + bw / 2} y={up ? mid - bh - 5 : mid + bh + 13} fontSize="9.5" textAnchor="middle" fill="var(--ink-faint)" className="mono">{it.symbol}</text>
          </g>); })}
      </svg>
      {hv != null && items[hv] && <div className="pointer-events-none absolute right-2 top-0 rounded-lg border border-line-strong bg-[var(--panel-solid)] px-2.5 py-1 text-xs"><b>{items[hv].symbol}</b> <span className={items[hv].pnl >= 0 ? "up-text" : "down-text"}>{usd(items[hv].pnl, { sign: true })}</span></div>}
    </div>
  );
}

export function Sparkline({ values, up, w = 96, h = 34 }: { values: number[]; up?: boolean; w?: number; h?: number }) {
  if (values.length < 2) return <svg width={w} height={h} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)] as [number, number]);
  const col = up ?? values[values.length - 1] >= values[0] ? "var(--up)" : "var(--down)";
  return <svg width={w} height={h}><motion.path d={smooth(pts)} fill="none" stroke={col} strokeWidth="1.8" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} /></svg>;
}

/** Price line with this system's buys and sells marked. */
export function PriceChart({ bars, marks, height = 220 }: { bars: { t: number; c: number }[]; marks: { t: number; kind: "buy" | "sell"; price: number }[]; height?: number }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const [hv, setHv] = useState<number | null>(null);
  if (bars.length < 2) return <div ref={ref} className="grid place-items-center text-sm text-dim" style={{ height }}>No price history available.</div>;
  const pad = { l: 46, r: 10, t: 10, b: 22 };
  const iw = w - pad.l - pad.r, ih = height - pad.t - pad.b;
  const vals = bars.map((b) => b.c).concat(marks.map((m) => m.price));
  const lo = Math.min(...vals) * 0.998, hi = Math.max(...vals) * 1.002;
  const x = (i: number) => pad.l + (i / (bars.length - 1)) * iw, y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * ih;
  const pts = bars.map((b, i) => [x(i), y(b.c)] as [number, number]);
  const line = smooth(pts);
  const up = bars[bars.length - 1].c >= bars[0].c;
  const col = up ? "var(--up)" : "var(--down)";
  const near = (t: number) => { let bi = 0, bd = Infinity; bars.forEach((b, i) => { const d = Math.abs(b.t - t); if (d < bd) { bd = d; bi = i; } }); return bi; };
  return (
    <div ref={ref} className="relative" style={{ height }}>
      <svg width={w} height={height} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHv(Math.min(bars.length - 1, Math.max(0, Math.round(((e.clientX - r.left - pad.l) / iw) * (bars.length - 1))))); }} onPointerLeave={() => setHv(null)}>
        {[0, 0.5, 1].map((f) => { const v = lo + (hi - lo) * f; return <g key={f}><line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="3 5" /><text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--ink-faint)" className="mono">{v.toFixed(2)}</text></g>; })}
        <motion.path d={line} fill="none" stroke={col} strokeWidth="2" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2 }} />
        {marks.map((m, i) => { const mx = x(near(m.t)), my = y(m.price); return <g key={i}><circle cx={mx} cy={my} r="6" fill={m.kind === "buy" ? "var(--cyan)" : "var(--amber)"} stroke="var(--bg)" strokeWidth="2" /><text x={mx} y={my - 10} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={m.kind === "buy" ? "var(--cyan)" : "var(--amber)"}>{m.kind === "buy" ? "BUY" : "SELL"}</text></g>; })}
        {hv != null && <g pointerEvents="none"><line x1={x(hv)} x2={x(hv)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-faint)" strokeDasharray="3 3" /><circle cx={x(hv)} cy={y(bars[hv].c)} r="4" fill={col} /></g>}
      </svg>
      {hv != null && <div className="pointer-events-none absolute right-2 top-1 rounded-lg border border-line-strong bg-[var(--panel-solid)] px-2.5 py-1 text-xs"><span className="text-faint">{when(new Date(bars[hv].t).toISOString(), "ET")}</span> <b className="num">${bars[hv].c.toFixed(2)}</b></div>}
    </div>
  );
}

export function TrustChart({ history, base, height = 70 }: { history: { trust: number }[]; base: number; height?: number }) {
  const [ref, w] = useSize<HTMLDivElement>();
  const vals = [base, ...history.map((h) => h.trust)];
  if (vals.length < 2) return <div ref={ref} className="flex items-center text-xs text-faint" style={{ height }}>No closed trades yet — trust is still the starting prior ({base.toFixed(2)}).</div>;
  const lo = Math.min(...vals, base) - 0.04, hi = Math.max(...vals, base) + 0.04;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (w - 8) + 4, height - 6 - ((v - lo) / (hi - lo)) * (height - 12)] as [number, number]);
  const up = vals[vals.length - 1] >= base;
  return <div ref={ref}><svg width={w} height={height}><line x1="0" x2={w} y1={pts[0][1]} y2={pts[0][1]} stroke="var(--line-strong)" strokeDasharray="3 4" /><motion.path d={smooth(pts)} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />{pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={up ? "var(--up)" : "var(--down)"} />)}</svg></div>;
}
