import { ConsoleShell } from "@/components/shell";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole(["karthik"]);
  return <ConsoleShell name={s.name}>{children}</ConsoleShell>;
}
