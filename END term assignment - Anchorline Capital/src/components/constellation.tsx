"use client";
import { useEffect, useRef } from "react";

/** Interactive particle network: nodes drift, link when near, and are drawn toward the pointer. */
export function Constellation({ density = 0.00011, className }: { density?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!;
    let w = 0, h = 0, raf = 0, run = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const mouse = { x: -999, y: -999 };
    type P = { x: number; y: number; vx: number; vy: number; r: number; hue: number };
    let ps: P[] = [];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const resize = () => {
      const r = cv.getBoundingClientRect(); w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(140, Math.floor(w * h * density));
      ps = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25, r: Math.random() * 1.6 + 0.6, hue: Math.random() < 0.5 ? 255 : 188 }));
    };
    const frame = () => {
      if (!run) return;
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        if (!reduce) {
          const dx = mouse.x - p.x, dy = mouse.y - p.y, d = Math.hypot(dx, dy);
          if (d < 180) { p.vx += (dx / d) * 0.012; p.vy += (dy / d) * 0.012; }
          p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx + 0.02; p.y += p.vy;
        }
        if (p.x < 0) p.x = w; if (p.x > w) p.x = 0; if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
      }
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const d = Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y);
          if (d < 120) { ctx.strokeStyle = `hsla(${ps[i].hue},90%,70%,${(1 - d / 120) * 0.22})`; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(ps[i].x, ps[i].y); ctx.lineTo(ps[j].x, ps[j].y); ctx.stroke(); }
        }
        const p = ps[i]; ctx.fillStyle = `hsla(${p.hue},95%,75%,.9)`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
    const leave = () => { mouse.x = mouse.y = -999; };
    const vis = () => { run = !document.hidden; if (run) frame(); };
    resize(); frame();
    window.addEventListener("resize", resize); window.addEventListener("pointermove", move); window.addEventListener("pointerleave", leave); document.addEventListener("visibilitychange", vis);
    return () => { run = false; cancelAnimationFrame(raf); window.removeEventListener("resize", resize); window.removeEventListener("pointermove", move); window.removeEventListener("pointerleave", leave); document.removeEventListener("visibilitychange", vis); };
  }, [density]);
  return <canvas ref={ref} className={className} style={{ width: "100%", height: "100%" }} aria-hidden />;
}
