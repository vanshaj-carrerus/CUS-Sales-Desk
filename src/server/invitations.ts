import { appUrl } from "./env";
import { codeEmail, inviteEmail, sendMail, MailError } from "./mail";
import type { UserDoc } from "./models";
import { INVITE_DAYS, OTP_MINUTES } from "./users";

/**
 * Sending never throws: a failed email must not hide the fact that the account or code was saved.
 * The caller gets `sent: false` plus a message, and the admin / user can retry.
 */
export type SendResult = { sent: true } | { sent: false; message: string };

function failure(err: unknown): SendResult {
  const message = err instanceof MailError ? err.message : "The email could not be sent.";
  console.error("[mail] send failed:", message);
  return { sent: false, message: "The email couldn't be sent. Check the mail settings, then try again." };
}

export async function sendInvite(user: UserDoc, token: string, origin: string): Promise<SendResult> {
  const url = `${appUrl(origin)}/accept-invite?token=${encodeURIComponent(token)}`;
  try {
    await sendMail({ to: user.email, ...inviteEmail({ name: user.name, inviter: user.invitedBy ?? "An admin", url, days: INVITE_DAYS }) });
    return { sent: true };
  } catch (err) {
    return failure(err);
  }
}

export async function sendCode(user: UserDoc, code: string): Promise<SendResult> {
  try {
    await sendMail({ to: user.email, ...codeEmail({ name: user.name, code, minutes: OTP_MINUTES }) });
    return { sent: true };
  } catch (err) {
    return failure(err);
  }
}
