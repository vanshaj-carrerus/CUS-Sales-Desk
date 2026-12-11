import { requireAdmin } from "@/server/auth";
import { sendTestExport } from "@/server/exportSchedule";
import { json, route } from "@/server/http";

/** Emails the signed-in admin a sample of the scheduled export, so they can check that it arrives. */
export const POST = route(async () => {
  const session = await requireAdmin();
  await sendTestExport(session);
  return json({ sentTo: session.email });
});
