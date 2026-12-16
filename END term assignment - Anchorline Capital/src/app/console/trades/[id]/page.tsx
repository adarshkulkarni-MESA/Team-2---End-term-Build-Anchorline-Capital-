"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { TradeDetail } from "@/components/trade";
import { Card } from "@/components/ui";

export default function TradePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <Link href="/console/trades" className="mb-4 inline-block text-[13px] font-semibold text-violet hover:underline">← Trade ledger</Link>
      <Card edge className="!overflow-visible"><div><TradeDetail id={Number(id)} /></div></Card>
    </>
  );
}
