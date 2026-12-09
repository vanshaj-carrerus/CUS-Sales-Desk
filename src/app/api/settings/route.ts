import { requireSession } from "@/server/auth";
import { json, readJson, route } from "@/server/http";
import { getSettings, listBackgrounds, saveSettings } from "@/server/settings";
import { settingsBody } from "@/server/validation";

/** The signed-in user's own settings and their uploaded images. Everyone has their own; nobody can see another's. */
export const GET = route(async () => {
  const { userId } = await requireSession();
  const [settings, backgrounds] = await Promise.all([getSettings(userId), listBackgrounds(userId)]);
  return json({ settings, backgrounds });
});

export const PUT = route(async (request) => {
  const { userId } = await requireSession();
  const body = await readJson(request, settingsBody);
  return json({ settings: await saveSettings(userId, body) });
});
