import { requireSession, startSession } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { changePassword } from "@/server/users";
import { changePasswordBody } from "@/server/validation";

/** POST { currentPassword, newPassword }: change your own password. Other devices are signed out; this one stays in. */
export const POST = route(async (request) => {
  const session = await requireSession();
  const body = await readJson(request, changePasswordBody);
  const user = await changePassword(session.userId, body.currentPassword, body.newPassword);
  await startSession(user);
  return json({ ok: true });
});
