import { requireRole } from "@/lib/auth";
import { Family } from "./view";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const s = await requireRole(["family", "karthik"]);
  const sp = await searchParams;
  const id = s.role === "family" ? s.family! : Math.min(14, Math.max(1, Number(sp.id) || 7));
  return <Family name={s.name} id={id} isKarthik={s.role === "karthik"} />;
}
