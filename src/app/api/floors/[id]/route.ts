import { requireAdmin } from "@/server/auth";
import { deleteFloor, renameFloor } from "@/server/floors";
import { json, readJson, route } from "@/server/http";
import { floorBody } from "@/server/validation";

type Ctx = RouteContext<"/api/floors/[id]">;

/** Admin: rename a floor they can see. */
export const PATCH = route<Ctx>(async (request, ctx) => {
  const session = await requireAdmin();
  const { id } = await ctx.params;
  const body = await readJson(request, floorBody);
  await renameFloor(session, id, body.name);
  return json({ ok: true });
});

/** Admin: delete a floor they can see. Refused while anyone is still on it. */
export const DELETE = route<Ctx>(async (_request, ctx) => {
  const session = await requireAdmin();
  const { id } = await ctx.params;
  await deleteFloor(session, id);
  return json({ ok: true });
});
