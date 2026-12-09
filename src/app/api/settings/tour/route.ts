import { requireSession } from "@/server/auth";
import { json, route } from "@/server/http";
import { markTourSeen } from "@/server/settings";

/** POST: the signed-in user finished or skipped the first-login tour, so it won't start by itself again. */
export const POST = route(async () => {
  const { userId } = await requireSession();
  await markTourSeen(userId);
  return json({ ok: true });
});
