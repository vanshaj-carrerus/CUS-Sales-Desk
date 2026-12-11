import { safeEqual } from "@/server/crypto";
import { runScheduledExport } from "@/server/exportSchedule";
import { errorResponse, json, route } from "@/server/http";

/**
 * Called once a day by the host's cron (vercel.json). It sends the emailed export when today is a send day.
 * Needs `Authorization: Bearer <CRON_SECRET>`: Vercel adds that header itself when CRON_SECRET is set.
 */
export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return errorResponse(503, "CRON_SECRET isn't set, so scheduled exports are switched off.");
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return errorResponse(401, "Unauthorized.");
  return json(await runScheduledExport());
});
