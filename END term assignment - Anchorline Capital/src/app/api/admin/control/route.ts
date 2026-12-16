import { NextResponse } from "next/server";
import { canControl, getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getRules, saveRules } from "@/lib/rules";
import { liquidateAll } from "@/lib/engine/exits";
import { runTick } from "@/lib/engine/tick";
import { sendDailyReportIfDue } from "@/lib/report";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const s = await getSession();
  if (!canControl(s)) return NextResponse.json({ error: "Controls are locked. Enter the control code to continue.", locked: s?.role === "karthik" }, { status: 403 });
  const { action } = await req.json().catch(() => ({}));
  const r = await getRules(true);
  try {
    switch (action) {
      case "pause":
        await saveRules({ ...r, entries_enabled: false }, "console:karthik");
        await audit("control", "Entries paused from the console", undefined, "warn");
        return NextResponse.json({ ok: true, message: "New entries paused." });
      case "resume":
        await saveRules({ ...r, entries_enabled: true, halted: false }, "console:karthik");
        await audit("control", "Trading resumed from the console");
        return NextResponse.json({ ok: true, message: "Trading resumed." });
      case "halt": {
        await saveRules({ ...r, halted: true, entries_enabled: false }, "console:karthik");
        const n = await liquidateAll("Kill-switch pressed in the console.");
        await audit("control", `Kill-switch: halted, ${n} position(s) closing`, undefined, "error");
        return NextResponse.json({ ok: true, message: `Halted. Closing ${n} position(s).` });
      }
      case "run": {
        const out = await runTick("tick");
        return NextResponse.json({ ok: true, message: "Pipeline pass finished.", out });
      }
      case "report": {
        const out = await sendDailyReportIfDue(new Date(), true);
        return NextResponse.json({ ok: out.sent, message: out.sent ? "Report sent to the committee address." : `Report not sent: ${out.reason}` });
      }
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: String(e.message) }, { status: 500 });
  }
}
