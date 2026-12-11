import { requireAdmin, requireSession } from "@/server/auth";
import { createFloor, listFloorsFor } from "@/server/floors";
import { json, readJson, route } from "@/server/http";
import { floorBody } from "@/server/validation";

/** The floors you can see (every floor for an admin with all of them, otherwise the ones you are on), with head counts. */
export const GET = route(async () => {
  const session = await requireSession();
  return json({ floors: await listFloorsFor(session) });
});

/** Admin: add a floor. An admin who isn't on every floor is put on the one they create. */
export const POST = route(async (request) => {
  const session = await requireAdmin();
  const body = await readJson(request, floorBody);
  return json({ floor: await createFloor(session, body.name) }, { status: 201 });
});
