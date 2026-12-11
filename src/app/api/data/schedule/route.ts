import { requireAdmin } from "@/server/auth";
import { getSchedule, saveSchedule } from "@/server/exportSchedule";
import { json, readJson, route } from "@/server/http";
import { scheduleBody } from "@/server/validation";

/** Any admin: the emailed-export setting. */
export const GET = route(async () => {
  await requireAdmin();
  return json({ schedule: await getSchedule() });
});

/** Admins with every floor: turn the emailed export on or off and choose what it holds. */
export const PUT = route(async (request) => {
  const session = await requireAdmin();
  const body = await readJson(request, scheduleBody);
  return json({ schedule: await saveSchedule(session, body) });
});
