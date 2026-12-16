"use client";
import { useState } from "react";
import { useLive } from "@/components/hooks";
import { Card, SectionTitle, Skeleton, Toast } from "@/components/ui";

export default function Access() {
  const { data } = useLive<any[]>("/api/data/families", 300_000);
  const [toast, setToast] = useState<string | null>(null);
  const [link, setLink] = useState<{ label: string; url: string } | null>(null);
  const mint = async (role: string, family?: number, labelTxt?: string) => {
    const r = await fetch("/api/auth/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, family }) });
    const j = await r.json();
    if (j.url) { setLink({ label: labelTxt ?? role, url: j.url }); try { await navigator.clipboard.writeText(j.url); setToast("Link copied — valid 14 days"); } catch { setToast("Link created below"); } }
  };
  return (
    <>
      <SectionTitle title="Access" sub="Share links sign someone straight into their own view (14 days). Family passcodes are derived from a secret salt, never stored." />
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {[["karthik", "Karthik · Console", "Everything, including controls"], ["anand", "Mr Anand · Brief", "Read-only portfolio summary"], ["family", "Family view (sample: 07)", "Own share only"]].map(([r, t, d]) => (
          <Card key={r} className="p-5"><div className="display text-lg font-semibold">{t}</div><p className="mt-1 text-[13px] text-dim">{d}</p><button className="btn btn-primary mt-4" onClick={() => mint(r, r === "family" ? 7 : undefined, t)}>Create share link</button></Card>))}</div>
      {link && <Card className="mb-4 p-4 text-[13px]"><b>{link.label}</b><div className="mono mt-1 break-all rounded-lg bg-black/20 p-2.5 text-dim">{link.url}</div></Card>}
      <Card className="p-5"><h3 className="display mb-3 text-lg font-semibold">The 14 client families</h3>
        {!data ? <Skeleton className="h-64" /> : <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>Family</th><th className="text-right">Share of pool</th><th>Passcode</th><th /></tr></thead><tbody>{data.map((f) => (
          <tr key={f.id} className="!cursor-default"><td className="font-semibold">{f.name}</td><td className="num text-right">{f.sharePct.toFixed(1)}%</td><td className="mono">{f.passcode}</td><td className="text-right"><button className="btn !py-1 !px-3" onClick={() => mint("family", f.id, f.name)}>Link</button></td></tr>))}</tbody></table></div>}
        <p className="mt-3 text-[12px] text-faint">Shares are an illustrative allocation of the pooled $100,000 (the brief doesn’t give the split); edit the <span className="mono">families</span> table to match real holdings.</p></Card>
      <Toast msg={toast} onDone={() => setToast(null)} />
    </>
  );
}
