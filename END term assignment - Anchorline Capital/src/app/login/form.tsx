"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Constellation } from "@/components/constellation";
import { Logo } from "@/components/shell";
import { cx } from "@/components/ui";

const ROLES = [
  { id: "karthik", name: "Karthik", sub: "Investment head", d: "Every trade, reason, cost and control.", icon: "◈", hint: "Console passcode" },
  { id: "anand", name: "Mr Anand", sub: "Owner", d: "A one-screen summary of how we’re doing.", icon: "◉", hint: "Owner passcode" },
  { id: "family", name: "Client family", sub: "Point of contact", d: "Your family’s share, in plain language.", icon: "❖", hint: "Family passcode (fam07-…)" },
] as const;

export function LoginForm({ linkError }: { linkError?: boolean }) {
  const router = useRouter();
  const [role, setRole] = useState<(typeof ROLES)[number]["id"]>("karthik");
  const [family, setFamily] = useState(7);
  const [pass, setPass] = useState("");
  const [err, setErr] = useState<string | null>(linkError ? "That access link is invalid or has expired." : null);
  const [busy, setBusy] = useState(false);
  const r = ROLES.find((x) => x.id === role)!;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, passcode: pass, family }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) router.push(j.home); else { setErr(j.error ?? "Sign-in failed"); setBusy(false); }
  };
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div className="absolute inset-0 grid-bg opacity-50" /><div className="absolute inset-0 opacity-80"><Constellation density={0.00007} /></div>
      <motion.div initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7 }} className="card card-edge relative z-10 w-full max-w-[560px] p-6 md:p-8">
        <Link href="/"><Logo /></Link>
        <h1 className="display mt-6 text-3xl font-semibold">Who’s looking in?</h1>
        <p className="mt-1 text-sm text-dim">Each view shows only what that person needs. Everything is read-only except Karthik’s controls.</p>
        <div className="mt-5 grid grid-cols-3 gap-2.5" role="radiogroup">
          {ROLES.map((x) => (
            <button key={x.id} role="radio" aria-checked={role === x.id} onClick={() => { setRole(x.id); setErr(null); }} className={cx("relative rounded-2xl border p-3 text-left transition-all", role === x.id ? "border-violet bg-violet/15" : "border-line hover:border-line-strong")}>
              {role === x.id && <motion.span layoutId="role-glow" className="absolute inset-0 rounded-2xl shadow-[0_0_30px_-6px_var(--violet)]" />}
              <div className="relative text-xl text-violet">{x.icon}</div><div className="relative mt-1 text-[13px] font-semibold">{x.name}</div><div className="relative text-[11px] text-faint">{x.sub}</div></button>))}
        </div>
        <AnimatePresence mode="wait"><motion.p key={role} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 text-[13px] text-dim">{r.d}</motion.p></AnimatePresence>
        <form onSubmit={submit} className="mt-5 space-y-3">
          {role === "family" && (
            <select className="input" value={family} onChange={(e) => setFamily(Number(e.target.value))} aria-label="Family">
              {Array.from({ length: 14 }, (_, i) => <option key={i} value={i + 1}>Family {String(i + 1).padStart(2, "0")}</option>)}</select>)}
          <input className="input" type="password" autoComplete="current-password" placeholder={r.hint} value={pass} onChange={(e) => setPass(e.target.value)} required />
          <AnimatePresence>{err && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down" role="alert">{err}</motion.div>}</AnimatePresence>
          <button className="btn btn-primary w-full !py-3" disabled={busy}>{busy ? "Checking…" : "Enter dashboard"}</button>
        </form>
        <p className="mt-4 text-center text-[11.5px] text-faint">Passcodes and share links are issued by Karthik. Paper-trading account only.</p>
      </motion.div>
    </div>
  );
}
