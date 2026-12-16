import { NextResponse } from "next/server";
import { canControl, getSession } from "@/lib/auth";
import { applyChanges, PARAMS, type Param } from "@/lib/mail/command";

export const dynamic = "force-dynamic";

/** Console edits go through exactly the same validation and hard envelope as emailed changes. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!canControl(s)) return NextResponse.json({ error: "Controls are locked. Enter the control code to continue.", locked: s?.role === "karthik" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const param = body.param as Param;
  if (!PARAMS.includes(param)) return NextResponse.json({ error: "Unknown parameter" }, { status: 400 });
  const out = await applyChanges([{ param, action: body.action ?? "set", value: body.value }], null, "console:karthik");
  return NextResponse.json({ outcomes: out });
}
