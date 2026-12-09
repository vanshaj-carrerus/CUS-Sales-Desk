import { startSession } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { assertNotLocked, clearFailures, recordFailure } from "@/server/rateLimit";
import { toSession } from "@/server/models";
import { bootstrapAdminIfNeeded, verifyLogin } from "@/server/users";
import { loginBody } from "@/server/validation";
import { ApiError } from "@/server/http";

/** POST { email, password }. Admins and employees sign in the same way; the account decides the role. */
export const POST = route(async (request) => {
  const body = await readJson(request, loginBody);

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const key = `${ip}|${body.email}`;
  await assertNotLocked(key);

  try {
    await bootstrapAdminIfNeeded(body.email, body.password);
    const user = await verifyLogin(body.email, body.password);
    await clearFailures(key);
    await startSession(user);
    return json({ session: toSession(user) });
  } catch (err) {
    // Only wrong credentials count towards the lockout, not "account disabled" and the like.
    if (err instanceof ApiError && err.status === 401) await recordFailure(key);
    throw err;
  }
});
