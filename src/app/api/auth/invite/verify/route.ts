import { startSession } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { toSession } from "@/server/models";
import { confirmCode } from "@/server/users";
import { verifyCodeBody } from "@/server/validation";

/** POST { token, code }: confirm the emailed code. Activates the account, applies the password and signs the person in. */
export const POST = route(async (request) => {
  const body = await readJson(request, verifyCodeBody);
  const user = await confirmCode(body.token, body.code);
  await startSession(user);
  return json({ session: toSession(user) });
});
