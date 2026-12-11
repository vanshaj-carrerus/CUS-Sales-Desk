import { requireManager } from "@/server/auth";
import { json, readJson, readQuery, route } from "@/server/http";
import { sendInvite } from "@/server/invitations";
import { toAccount } from "@/server/models";
import { deleteUser, updateUser } from "@/server/users";
import { deleteUserQuery, updateUserBody } from "@/server/validation";

type Ctx = RouteContext<"/api/users/[id]">;

/** Rename, change role, floors or report type, enable/disable, or fix an invited person's email. Only for people you manage. */
export const PATCH = route<Ctx>(async (request, ctx) => {
  const admin = await requireManager();
  const { id } = await ctx.params;
  const body = await readJson(request, updateUserBody);
  const { user, inviteToken } = await updateUser(admin, id, body);
  // A corrected email address gets a fresh invitation; the old link is dead.
  const result = inviteToken ? await sendInvite(user, inviteToken, request.nextUrl.origin) : null;
  return json({
    user: toAccount(user),
    ...(result ? { emailSent: result.sent, ...(result.sent ? {} : { emailError: result.message }) } : {}),
  });
});

/** Remove an account you manage. Refuses if it has reports unless `?withReports=true`. */
export const DELETE = route<Ctx>(async (request, ctx) => {
  const admin = await requireManager();
  const { id } = await ctx.params;
  const query = readQuery(request, deleteUserQuery);
  await deleteUser(admin, id, query.withReports === "true");
  return json({ ok: true });
});
