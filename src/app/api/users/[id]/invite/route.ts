import { requireManager } from "@/server/auth";
import { json, route } from "@/server/http";
import { sendInvite } from "@/server/invitations";
import { toAccount } from "@/server/models";
import { reissueInvite } from "@/server/users";

/**
 * Send a new invitation link (for people you manage). Use it when the email never arrived or the link expired. For someone who is
 * already active it works as a password reset: they set a new password and confirm a code, and their old
 * password keeps working until they do.
 */
export const POST = route<RouteContext<"/api/users/[id]/invite">>(async (request, ctx) => {
  const admin = await requireManager();
  const { id } = await ctx.params;
  const { user, inviteToken } = await reissueInvite(admin, id);
  const result = await sendInvite(user, inviteToken, request.nextUrl.origin);
  return json({ user: toAccount(user), emailSent: result.sent, ...(result.sent ? {} : { emailError: result.message }) });
});
