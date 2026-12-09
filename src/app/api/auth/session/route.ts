import { getSession } from "@/server/auth";
import { todayInAppTimezone } from "@/server/clock";
import { json, route } from "@/server/http";

/**
 * The current session (or null when signed out) and the server's idea of today's date, which the UI uses for
 * "today" everywhere. Never an error, so the client can call it on every load.
 */
export const GET = route(async () => json({ session: await getSession(), today: todayInAppTimezone() }));
