"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Constellation } from "./constellation";
import { useClocks, Logo, ThemeToggle } from "./shell";

export function ViewShell({ name, children, back }: { name: string; children: ReactNode; back?: { href: string; label: string } }) {
  const router = useRouter();
  const { et, ist } = useClocks();
  return (
    <div className="relative min-h-dvh">
      <div className="pointer-events-none fixed inset-0 -z-10 opacity-40"><Constellation density={0.00005} /></div>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-[var(--bg)]/70 px-4 py-3 backdrop-blur-xl md:px-8">
        <Link href="/"><Logo size={30} /></Link>
        <div className="flex items-center gap-3"><span className="mono hidden text-[12px] text-faint sm:inline">ET {et} · IST {ist}</span>
          {back && <Link href={back.href} className="btn !py-1.5">{back.label}</Link>}
          <ThemeToggle />
          <button className="btn !py-1.5" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}>Sign out</button></div>
      </header>
      <main className="mx-auto max-w-[1100px] px-4 pb-16 pt-8 md:px-8">
        <p className="mb-6 text-[13px] text-faint">Signed in as <b className="text-dim">{name}</b> · paper-trading account, no real money</p>{children}</main>
    </div>
  );
}
