"use client";
import { Card } from "./ui";

/** Honest status of every integration. Shown whenever something the pilot needs is not connected. */
export function SetupBanner({ flags, alpacaError }: { flags: { database: boolean; alpaca: boolean; llm: boolean; mail: boolean }; alpacaError?: string | null }) {
  const items = [
    !flags.alpaca && ["Alpaca paper keys missing", "Add ALPACA_KEY_ID and ALPACA_SECRET_KEY (paper account). Until then no orders are placed and no portfolio data is shown."],
    flags.alpaca && alpacaError && ["Alpaca is not answering", alpacaError],
    !flags.llm && ["AI reader not connected", "Set ANTHROPIC_API_KEY. Without it a conservative keyword fallback reads the news and will rarely trade."],
    !flags.mail && ["Mailbox not connected", "Set MAIL_USER and MAIL_APP_PASSWORD (Gmail app password). Daily reports and emailed rule changes cannot work until then."],
  ].filter(Boolean) as [string, string][];
  if (!items.length) return null;
  return (
    <Card className="mb-6 border-amber/40 p-4" edge>
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-amber"><span className="live-dot warn" /> {items.length} integration{items.length > 1 ? "s" : ""} need attention — nothing is faked while they’re missing</div>
      <ul className="grid gap-2 md:grid-cols-2">{items.map(([t, d]) => <li key={t} className="rounded-xl border border-line bg-black/10 p-3 text-[13px]"><b>{t}</b><div className="mt-0.5 text-dim">{d}</div></li>)}</ul>
    </Card>
  );
}
