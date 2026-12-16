import { Landing } from "@/components/landing";
import { getSession, homeFor } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSession();
  return <Landing signedIn={s ? { href: homeFor(s), name: s.name } : null} />;
}
