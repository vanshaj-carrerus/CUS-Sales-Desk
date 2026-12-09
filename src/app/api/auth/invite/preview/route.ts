import { json, readQuery, route } from "@/server/http";
import { previewInvite } from "@/server/users";
import { previewInviteQuery } from "@/server/validation";

/** GET ?token=: who the invitation is for and which step they're on ("password" or "verify"). */
export const GET = route(async (request) => {
  const { token } = readQuery(request, previewInviteQuery);
  return json(await previewInvite(token));
});
