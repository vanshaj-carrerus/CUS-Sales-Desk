import { sendCode } from "@/server/invitations";
import { json, readJson, route } from "@/server/http";
import { acceptInvite } from "@/server/users";
import { acceptInviteBody } from "@/server/validation";

/** POST { token, password }: save the chosen password (pending) and email a 6-digit code. */
export const POST = route(async (request) => {
  const body = await readJson(request, acceptInviteBody);
  const { user, code } = await acceptInvite(body.token, body.password);
  const result = await sendCode(user, code);
  return json({ email: user.email, emailSent: result.sent, ...(result.sent ? {} : { emailError: result.message }) });
});
