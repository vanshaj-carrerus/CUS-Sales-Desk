import { requireManager } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { sendInvite } from "@/server/invitations";
import { toAccount } from "@/server/models";
import { createUser, listAccounts } from "@/server/users";
import { createUserBody } from "@/server/validation";

/** Admins and team leaders: the accounts they manage (people on their floors), with status. */
export const GET = route(async () => {
  const actor = await requireManager();
  return json({ users: await listAccounts(actor) });
});

/**
 * Invite someone: an admin can invite admins, team leaders and employees onto their floors, a team leader employees.
 * Creates the account (status "invited") and emails the set-password link. If the email fails the account still
 * exists; `emailSent: false` tells the UI to offer "Resend".
 */
export const POST = route(async (request) => {
  const actor = await requireManager();
  const body = await readJson(request, createUserBody);
  const { user, inviteToken } = await createUser(actor, {
    email: body.email,
    name: body.name,
    role: body.role,
    focus: body.focus ?? null,
    allFloors: body.allFloors,
    floorIds: body.floorIds,
  });
  const result = await sendInvite(user, inviteToken, request.nextUrl.origin);
  return json({ user: toAccount(user), emailSent: result.sent, ...(result.sent ? {} : { emailError: result.message }) }, { status: 201 });
});
