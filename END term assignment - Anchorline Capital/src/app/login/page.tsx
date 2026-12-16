import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await getSession();
  if (s) redirect(homeFor(s));
  const sp = await searchParams;
  return <LoginForm linkError={sp.error === "link"} />;
}
