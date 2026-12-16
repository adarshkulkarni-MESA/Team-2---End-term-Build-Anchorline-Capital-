"use client";
import { motion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { Constellation } from "./constellation";
import { useLive } from "./hooks";
import { Logo, ThemeToggle } from "./shell";
import { Card, Count, Reveal, Chip } from "./ui";
import { pct, usd, ago } from "./format";

const STEPS = [
  { n: "01", t: "Read", d: "SEC 8-K filings, wire releases, Alpaca news and Federal Reserve statements are pulled every five minutes, de-duplicated and tied to a ticker.", c: "var(--cyan)" },
  { n: "02", t: "Judge", d: "An AI reader turns each item into structured facts and must quote the source verbatim. No quote, no trade. Rumours and hype are discarded.", c: "var(--violet)" },
  { n: "03", t: "Gate", d: "Code, not the model, decides: 17 ordered checks on size, cash, timing, liquidity, spread and rules from Karthik’s emails.", c: "#c26bff" },
  { n: "04", t: "Trade", d: "A bracket order goes to the Alpaca paper account with a stop, a target and a hard sell-by date. Every order carries its written reason.", c: "var(--up)" },
  { n: "05", t: "Learn", d: "When a trade closes, the news source that triggered it is credited or debited against SPY. Sources that mislead count for less tomorrow.", c: "var(--amber)" },
];
const GUARDS = [
  ["10%", "Per-stock ceiling", "Sized on the worst-case fill, re-checked while held. No email can raise it."],
  ["3 days", "Maximum hold", "Every position is sold within three trading days, or at the pilot’s end, whichever is first."],
  ["≥ 5%", "Cash floor", "The account can never run out of cash: orders shrink or stop before the reserve is touched."],
  ["Paper", "Hard-locked broker", "The app refuses to start unless the broker address is Alpaca’s paper endpoint."],
  ["Quote", "Evidence required", "The AI must quote the source text verbatim. We verify the quote exists before any order."],
  ["STOP", "Kill-switch", "One emailed word or one button halts trading and sells everything."],
];

export function Landing({ signedIn }: { signedIn: { href: string; name: string } | null }) {
  const { data } = useLive<any>("/api/public/summary", 20_000);
  const hero = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: hero, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const live = data?.heartbeat && Date.now() - new Date(data.heartbeat).getTime() < 15 * 60_000;
  return (
    <div className="relative overflow-x-clip">
      <header className="absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[1200px] items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-2"><ThemeToggle />
          <Link href={signedIn?.href ?? "/login"} className="btn btn-primary">{signedIn ? "Open my dashboard" : "Sign in"}</Link></div>
      </header>

      <section ref={hero} className="relative grid min-h-[100dvh] place-items-center px-5 pb-16 pt-28">
        <div className="absolute inset-0 grid-bg opacity-60" /><div className="absolute inset-0"><Constellation /></div>
        <div className="pointer-events-none absolute left-1/2 top-[18%] h-[420px] w-[620px] -translate-x-1/2 rounded-full bg-violet/25 blur-[120px]" />
        <motion.div style={{ y, opacity: fade }} className="relative z-10 mx-auto max-w-[980px] text-center">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-6 inline-flex flex-wrap items-center justify-center gap-2">
            <Chip kind="cyan">Paper trading only</Chip><Chip>$100,000 · 14–18 Dec 2026</Chip><Chip kind={live ? "up" : "amber"}><i className={`live-dot ${live ? "" : "warn"}`} /> {live ? "system live" : "awaiting first run"}</Chip>
          </motion.div>
          <h1 className="display text-[clamp(2.6rem,7.4vw,5.6rem)] font-semibold leading-[0.98]">
            {"Every trade has a".split(" ").map((w, i) => <motion.span key={i} className="mr-[0.25em] inline-block" initial={{ opacity: 0, y: 40, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.15 + i * 0.08, duration: 0.8 }}>{w}</motion.span>)}
            <br /><motion.span className="grad-text inline-block" initial={{ opacity: 0, y: 40, filter: "blur(10px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.6, duration: 0.9 }}>reason you can read.</motion.span>
          </h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="mx-auto mt-6 max-w-[680px] text-[17px] leading-relaxed text-dim">
            Anchorline’s pilot reads company news, regulator filings and economic releases on its own, trades a $100,000 paper portfolio inside hard risk rules, writes down why — with the link — and learns which sources to trust.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2 }} className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href={signedIn?.href ?? "/login"} className="btn btn-primary !px-6 !py-3 !text-[15px]">{signedIn ? "Open my dashboard →" : "Enter the dashboard →"}</Link>
            <a href="#how" className="btn !px-6 !py-3 !text-[15px]">See how it decides</a>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4, duration: 0.8 }} className="mx-auto mt-14 grid max-w-[860px] grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Portfolio", data?.equity != null ? <Count value={data.equity} format={(n) => usd(n, { dp: 0 })} /> : "—"],
              ["Return since start", data?.returnPct != null ? <Count value={data.returnPct} format={(n) => pct(n)} className={data.returnPct >= 0 ? "up-text" : "down-text"} /> : "—"],
              ["Completed trades", <><Count value={data?.closed ?? 0} format={(n) => Math.round(n).toString()} /><span className="text-faint text-base"> / 20</span></>],
              ["Open positions", <Count value={data?.open ?? 0} format={(n) => Math.round(n).toString()} />],
            ].map(([l, v], i) => (
              <Card key={i} className="px-4 py-4 text-left"><div className="text-[11px] uppercase tracking-widest text-faint">{l}</div><div className="num mt-1 text-2xl font-semibold">{v}</div></Card>))}
          </motion.div>
          {data && data.equity == null && <p className="mt-3 text-[12.5px] text-faint">Broker data appears here once the paper account is connected. Nothing on this page is simulated.</p>}
          {data?.heartbeat && <p className="mt-3 text-[12px] text-faint">Last pipeline heartbeat {ago(data.heartbeat)}</p>}
        </motion.div>
      </section>

      <section id="how" className="relative mx-auto max-w-[1200px] px-5 py-24">
        <Reveal><p className="text-[12px] font-semibold uppercase tracking-[.25em] text-violet">The loop</p><h2 className="display mt-2 max-w-[640px] text-4xl font-semibold">Five steps, no analyst, no one awake at 2 a.m.</h2></Reveal>
        <div className="relative mt-12 grid gap-4 md:grid-cols-5">
          <div className="absolute left-[10%] right-[10%] top-[27px] hidden h-px bg-gradient-to-r from-cyan via-violet to-amber opacity-40 md:block" />
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 0.08}>
              <motion.div whileHover={{ y: -6 }} className="card h-full p-5">
                <div className="relative mb-4 grid h-[54px] w-[54px] place-items-center rounded-2xl border border-line-strong bg-black/20 display text-lg font-semibold" style={{ color: s.c, boxShadow: `0 0 30px -8px ${s.c}` }}>{s.n}</div>
                <h3 className="display text-xl font-semibold">{s.t}</h3><p className="mt-2 text-[13.5px] leading-relaxed text-dim">{s.d}</p>
              </motion.div>
            </Reveal>))}
        </div>
      </section>

      <section className="relative mx-auto max-w-[1200px] px-5 py-16">
        <Reveal><p className="text-[12px] font-semibold uppercase tracking-[.25em] text-cyan">Guardrails</p><h2 className="display mt-2 max-w-[700px] text-4xl font-semibold">Built around the committee’s one fear: a single bad decision.</h2></Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GUARDS.map(([big, t, d], i) => (<Reveal key={t} delay={i * 0.06}><div className="card card-edge h-full p-6"><div className="grad-text display text-4xl font-semibold">{big}</div><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-1.5 text-[13.5px] leading-relaxed text-dim">{t && d}</p></div></Reveal>))}
        </div>
      </section>

      <section className="relative mx-auto max-w-[1200px] px-5 py-16">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <Reveal><p className="text-[12px] font-semibold uppercase tracking-[.25em] text-amber">Auditable by design</p><h2 className="display mt-2 text-4xl font-semibold">Read why. Click the link. Check the quote.</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-dim">Each trade stores a written explanation: the news item, the verbatim evidence, the score arithmetic, the risk-gate result and the exit plan. The same text goes into Karthik’s evening email.</p></Reveal>
          <Reveal delay={0.1}><div className="card p-5 font-mono text-[12.5px] leading-relaxed"><div className="mb-3 flex items-center justify-between"><Chip>format example — not a real trade</Chip><span className="text-faint">trade #—</span></div>
            <p><b className="text-violet">TRIGGER</b> “&lt;headline&gt;” — &lt;source&gt;, published &lt;time&gt;. Source: &lt;link&gt;</p>
            <p className="mt-2"><b className="text-violet">EVIDENCE</b> “&lt;sentence copied verbatim from the source&gt;”</p>
            <p className="mt-2"><b className="text-violet">SCORE</b> magnitude × confidence × (1 − priced-in) × freshness × (0.4 + credibility)</p>
            <p className="mt-2"><b className="text-violet">RISK</b> all gate checks passed · stop −4% · target +8% · forced sale by day 3</p></div></Reveal>
        </div>
      </section>

      <section className="relative mx-auto max-w-[1200px] px-5 py-16">
        <Reveal><h2 className="display text-4xl font-semibold">One system, three views.</h2></Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[["Karthik", "Investment head · full picture", "Every trade and its reason, news intelligence, source trust, conditions, daily cost, kill-switch."], ["Client families", "Point of contact · their share", "Their slice of the portfolio in plain language, with safety checks and what changed today."], ["Mr Anand", "Owner · the summary", "Are we up? By how much against the market? One screen, big type."]].map(([t, s, d], i) => (
            <Reveal key={t} delay={i * 0.08}><Link href="/login" className="card card-edge block h-full p-6 transition-transform hover:-translate-y-1"><div className="display text-2xl font-semibold">{t}</div><div className="mt-1 text-[12.5px] font-semibold text-cyan">{s}</div><p className="mt-3 text-[14px] leading-relaxed text-dim">{d}</p><div className="mt-4 text-sm font-semibold text-violet">Sign in →</div></Link></Reveal>))}
        </div>
      </section>

      <footer className="border-t border-line px-5 py-10 text-center text-[12.5px] text-faint">
        <div className="mx-auto max-w-[900px]">Anchorline Capital · News-driven pilot · Built by <b className="text-dim">Adarsh Kulkarni</b>. Paper-trading account only; no real money is connected. This is a learning exercise and nothing here is investment advice.</div>
      </footer>
    </div>
  );
}
