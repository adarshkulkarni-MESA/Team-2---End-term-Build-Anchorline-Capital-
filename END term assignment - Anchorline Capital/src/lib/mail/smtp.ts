import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env";
import { q } from "../db";

export function mailConfigured() { return !!(env.mailUser && env.mailPass); }

let transport: Transporter | null = null;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.smtpHost, port: 465, secure: true, auth: { user: env.mailUser!, pass: env.mailPass! },
      connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
    });
  }
  return transport;
}

export interface Outgoing {
  to: string; subject: string; text: string; html?: string; inReplyTo?: string; references?: string; kind: string;
}

/** Send and record. Failures are recorded (status=failed) and rethrown so callers can retry. */
export async function sendMail(m: Outgoing): Promise<string | null> {
  if (!mailConfigured()) {
    await q("insert into emails(direction, to_addr, subject, body, kind, status, error) values ('out',$1,$2,$3,$4,'failed','mail credentials not configured')",
      [m.to, m.subject, m.text, m.kind]);
    throw new Error("Mail is not configured (MAIL_USER / MAIL_APP_PASSWORD)");
  }
  try {
    const info = await getTransport().sendMail({
      from: `"Anchorline Pilot" <${env.mailUser}>`, to: m.to, subject: m.subject, text: m.text, html: m.html,
      inReplyTo: m.inReplyTo, references: m.references,
    });
    await q("insert into emails(direction, message_id, in_reply_to, from_addr, to_addr, subject, body, kind, status) values ('out',$1,$2,$3,$4,$5,$6,$7,'sent') on conflict do nothing",
      [info.messageId, m.inReplyTo ?? null, env.mailUser, m.to, m.subject, m.text, m.kind]);
    return info.messageId;
  } catch (e: any) {
    await q("insert into emails(direction, from_addr, to_addr, subject, body, kind, status, error) values ('out',$1,$2,$3,$4,$5,'failed',$6)",
      [env.mailUser, m.to, m.subject, m.text, m.kind, String(e.message).slice(0, 300)]);
    throw e;
  }
}
