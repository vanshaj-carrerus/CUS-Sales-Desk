import { requireAdmin } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { sendInvite } from "@/server/invitations";
import { toAccount } from "@/server/models";
import { createUser, listAccounts } from "@/server/users";
import { createUserBody } from "@/server/validation";

/** Admin: every account, with status. */
export const GET = route(async () => {
  await requireAdmin();
  return json({ users: await listAccounts() });
});

/**
 * Admin: invite someone as an employee or another admin. Creates the account (status "invited") and emails the
 * set-password link. If the email fails the account still exists; `emailSent: false` tells the UI to offer "Resend".
 */
export const POST = route(async (request) => {
  const admin = await requireAdmin();
  const body = await readJson(request, createUserBody);
  const { user, inviteToken } = await createUser({
    email: body.email,
    name: body.name,
    role: body.role,
    focus: body.focus ?? null,
    invitedBy: admin.name,
  });
  const result = await sendInvite(user, inviteToken, request.nextUrl.origin);
  return json({ user: toAccount(user), emailSent: result.sent, ...(result.sent ? {} : { emailError: result.message }) }, { status: 201 });
});
