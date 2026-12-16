import { NextResponse } from "next/server";
import { familyPasscode, getSession } from "@/lib/auth";
import * as v from "@/lib/views";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ view: string }> }) {
  const { view } = await ctx.params;
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const forbidden = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    let data: unknown;
    if (view === "family") {
      const id = s.role === "family" ? s.family! : s.role === "karthik" ? Number(sp.get("id") ?? 7) : 0;
      if (!id) return forbidden();
      data = await v.familyView(id);
    } else if (view === "families") {
      if (s.role !== "karthik") return forbidden();
      data = (await v.familiesList()).map((f) => ({ ...f, passcode: familyPasscode(f.id) }));
    } else if (view === "overview") {
      if (s.role === "family") return forbidden();
      data = await v.overview();
    } else if (view === "equity") {
      data = await v.equitySeries(sp.get("range") ?? "1W");
    } else {
      if (s.role !== "karthik") return forbidden();
      switch (view) {
        case "trades":
          data = await v.tradesList({
            status: sp.get("status") ?? undefined, symbol: sp.get("symbol") ?? undefined, from: sp.get("from") ?? undefined,
            to: sp.get("to") ?? undefined, q: sp.get("q") ?? undefined, outcome: sp.get("outcome") ?? undefined, source: sp.get("source") ?? undefined,
          });
          break;
        case "trade": {
          const d = await v.tradeDetail(Number(sp.get("id")));
          if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
          data = d;
          break;
        }
        case "symbols": data = await v.symbolCards(); break;
        case "symbol": data = await v.symbolDetail(sp.get("s") ?? ""); break;
        case "news": data = await v.newsFeed({ status: sp.get("status") ?? undefined, source: sp.get("source") ?? undefined, q: sp.get("q") ?? undefined }); break;
        case "sources": data = await v.sourcesView(); break;
        case "rules": data = await v.rulesView(); break;
        case "costs": data = await v.costsView(); break;
        case "audit": data = await v.auditView(150, sp.get("level") ?? undefined); break;
        case "health": data = await v.healthView(); break;
        default: return NextResponse.json({ error: "Unknown view" }, { status: 404 });
      }
    }
    return NextResponse.json({ data, at: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message ?? e) }, { status: 500 });
  }
}
