import { requireRole } from "@/lib/auth";
import { Brief } from "./view";

export const dynamic = "force-dynamic";
export default async function Page() { const s = await requireRole(["anand", "karthik"]); return <Brief name={s.name} isKarthik={s.role === "karthik"} />; }
