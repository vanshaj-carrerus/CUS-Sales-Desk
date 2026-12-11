import nodemailer, { type Transporter } from "nodemailer";

export interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
}

/** Why a send failed, with a message that is safe to log and never contains credentials. */
export class MailError extends Error {
  constructor(
    public kind: "auth" | "network" | "config" | "other",
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "MailError";
  }
}

const BRAND = "CUS Sales Desk";

type MailBody = Omit<MailInput, "to">;

type Sender = Pick<Transporter, "sendMail">;
let transporter: Sender | null = null;

/** The Gmail app password, with the spaces Google displays ("abcd efgh ijkl mnop") and any quotes removed. */
function credentials(): { user: string; pass: string } | null {
  // Explicit "never send" switch for local work; ignored in production.
  if (process.env.MAIL_MODE === "console" && process.env.NODE_ENV !== "production") return null;
  const user = process.env.EMAIL_USER?.trim();
  const pass = (process.env.EMAIL_PASS ?? process.env.EMAIL_PASSWORD)?.replace(/[\s"']/g, "");
  return user && pass ? { user, pass } : null;
}

/** Gmail transport using only EMAIL_USER + EMAIL_PASS (a Gmail app password). */
function getTransporter(): Sender | null {
  const c = credentials();
  if (!c) return null;
  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: c.user, pass: c.pass },
    // Fail fast instead of hanging a request when the network or DNS is slow.
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
  });
  return transporter;
}

/** Classify an SMTP/network error and strip anything that could contain the credentials before it is logged. */
export function toMailError(err: unknown): MailError {
  const e = err as { code?: string; responseCode?: number; message?: string };
  let msg = String(e?.message ?? "unknown error").split("\n")[0];
  const c = credentials();
  for (const secret of [c?.pass, c?.user]) if (secret) msg = msg.split(secret).join("[redacted]");
  msg = msg.slice(0, 200);
  if (e?.responseCode === 535 || e?.responseCode === 534 || /invalid login|username and password not accepted|badcredentials/i.test(msg)) {
    return new MailError("auth", `Gmail rejected the login (${msg}). Check EMAIL_USER and the Google app password.`, e?.code);
  }
  if (["EDNS", "ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNRESET", "EAI_AGAIN"].includes(e?.code ?? "")) {
    return new MailError("network", `Could not reach the mail server (${e?.code}: ${msg}).`, e?.code);
  }
  return new MailError("other", msg, e?.code);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Send an email.
 *  - Configured: sends through Gmail. A transient NETWORK error is retried once; authentication failures are never
 *    retried (repeated bad logins can get the Google account throttled). Failures throw a MailError, and success is
 *    only reported when Gmail accepted the message.
 *  - Not configured: development prints the message (links and codes included) to the server console;
 *    production refuses to send.
 */
export async function sendMail(input: MailInput): Promise<{ mode: "gmail" | "console" }> {
  const t = getTransporter();
  const c = credentials();
  if (!t || !c) {
    if (process.env.NODE_ENV === "production") {
      throw new MailError("config", "Email is not configured; set EMAIL_USER and EMAIL_PASS (refusing to send in production without them).");
    }
    const files = input.attachments?.map((a) => `${a.filename} (${Math.ceil(a.content.length / 1024)} KB)`).join(", ");
    console.log(`\n[mail:dev] To: ${input.to}\n[mail:dev] Subject: ${input.subject}${files ? `\n[mail:dev] Attached: ${files}` : ""}\n${input.text}\n`);
    return { mode: "console" };
  }
  const message = { from: `${BRAND} <${c.user}>`, ...input };
  try {
    await t.sendMail(message);
  } catch (first) {
    const mapped = toMailError(first);
    if (mapped.kind !== "network") throw mapped;
    await sleep(1500);
    try {
      await t.sendMail(message);
    } catch (second) {
      throw toMailError(second);
    }
  }
  return { mode: "gmail" };
}

// --------------------------------------------------------------------------
// Templates (inline styles for email-client compatibility)
// --------------------------------------------------------------------------

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, footer: string): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#333333;">
<table role="presentation" style="border-collapse:collapse;width:100%;max-width:600px;margin:20px auto;background:#ffffff;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.1);">
<tr><td style="background:#2f4bc0;color:#ffffff;padding:20px;text-align:center;border-radius:8px 8px 0 0;"><h1 style="margin:0;font-size:20px;">${escapeHtml(title)}</h1></td></tr>
<tr><td style="padding:30px;text-align:center;">${body}</td></tr>
<tr><td style="padding:20px;text-align:center;font-size:12px;color:#666666;background:#f4f4f4;border-radius:0 0 8px 8px;">
<p style="margin:0 0 8px;">${footer}</p>
<p style="margin:0;">&copy; ${year} CUS Tech. All rights reserved.</p></td></tr>
</table></body></html>`;
}

export function inviteEmail(p: { name: string; inviter: string; url: string; days: number }): MailBody {
  const subject = `You're invited to ${BRAND}`;
  const text =
    `Hello ${p.name || "there"},\n\n${p.inviter} invited you to ${BRAND}.\n\n` +
    `Set your password here (valid for ${p.days} days):\n${p.url}\n\n` +
    `After you choose a password we'll email a 6-digit code to verify this address.\n\n` +
    `If you weren't expecting this invitation, ignore this email.`;
  const html = layout(
    `You're invited to ${BRAND}`,
    `<p style="margin:0 0 15px;line-height:1.5;">Hello ${escapeHtml(p.name || "there")},</p>
<p style="margin:0 0 20px;line-height:1.5;">${escapeHtml(p.inviter)} invited you to ${BRAND}. Set your password to get started.</p>
<a href="${escapeHtml(p.url)}" style="display:inline-block;background:#2f4bc0;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:600;">Set your password</a>
<p style="margin:20px 0 8px;line-height:1.5;font-size:13px;color:#555555;">This link is valid for ${p.days} days. After you choose a password we&#39;ll email a 6-digit code to verify this address.</p>
<p style="margin:0;line-height:1.5;font-size:12px;color:#777777;word-break:break-all;">If the button does not work, copy this link:<br>${escapeHtml(p.url)}</p>`,
    "If you were not expecting this invitation, ignore this email.",
  );
  return { subject, text, html };
}

export function exportEmail(p: { name: string; filename: string; summary: string[]; covers: string; floorsNote: string | null }): MailBody {
  const subject = `${BRAND} data export: ${p.covers}`;
  const text =
    `Hello ${p.name || "there"},\n\nHere is your ${BRAND} data export (${p.covers}). It is attached as ${p.filename}.\n\n` +
    `${p.summary.join("\n")}\n\n${p.floorsNote ? `${p.floorsNote}\n\n` : ""}` +
    `You can import this file back from the Data page, where you can also change when these emails arrive.`;
  const rows = p.summary.map((line) => `<li style="margin:0 0 4px;">${escapeHtml(line)}</li>`).join("");
  const html = layout(
    "Your data export",
    `<p style="margin:0 0 15px;line-height:1.5;">Hello ${escapeHtml(p.name || "there")},</p>
<p style="margin:0 0 15px;line-height:1.5;">Your ${BRAND} data export (${escapeHtml(p.covers)}) is attached as <strong>${escapeHtml(p.filename)}</strong>.</p>
<ul style="margin:0 0 15px;padding:0;list-style:none;line-height:1.5;color:#555555;">${rows}</ul>
${p.floorsNote ? `<p style="margin:0 0 15px;line-height:1.5;font-size:13px;color:#555555;">${escapeHtml(p.floorsNote)}</p>` : ""}
<p style="margin:0;line-height:1.5;font-size:13px;color:#555555;">Open the Data page in ${BRAND} to import this file again or to change when these emails arrive.</p>`,
    "This is an automated message. Please do not reply directly to this email.",
  );
  return { subject, text, html };
}

export function codeEmail(p: { name: string; code: string; minutes: number }): MailBody {
  const subject = `Your ${BRAND} verification code`;
  const text =
    `Hello ${p.name || "there"},\n\nYour verification code is: ${p.code}\n\n` +
    `It expires in ${p.minutes} minutes. If you did not request this, ignore this email and contact your administrator.`;
  const html = layout(
    "Verify your email",
    `<p style="margin:0 0 15px;line-height:1.5;">Hello ${escapeHtml(p.name || "there")},</p>
<p style="margin:0 0 15px;line-height:1.5;">Your verification code is:</p>
<div style="font-size:26px;font-weight:bold;letter-spacing:6px;color:#2f4bc0;margin:20px 0;padding:10px 18px;background:#eef1fb;border-radius:4px;display:inline-block;">${escapeHtml(p.code)}</div>
<p style="margin:0 0 15px;line-height:1.5;">It expires in ${p.minutes} minutes. If you did not request this, ignore this email and contact your administrator.</p>`,
    "This is an automated message. Please do not reply directly to this email.",
  );
  return { subject, text, html };
}
