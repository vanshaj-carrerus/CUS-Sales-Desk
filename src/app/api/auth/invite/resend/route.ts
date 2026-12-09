import { sendCode } from "@/server/invitations";
import { ApiError, json, readJson, route } from "@/server/http";
import { issueNewCode } from "@/server/users";
import { resendCodeBody } from "@/server/validation";

/** POST { token }: email a new code (at most one a minute). */
export const POST = route(async (request) => {
  const body = await readJson(request, resendCodeBody);
  const { user, code } = await issueNewCode(body.token);
  const result = await sendCode(user, code);
  if (!result.sent) throw new ApiError(502, result.message);
  return json({ ok: true });
});
