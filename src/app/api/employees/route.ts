import { requireSession } from "@/server/auth";
import { json, route } from "@/server/http";
import { listEmployeesFor } from "@/server/users";

/** Employees the UI needs to label reports: admins get everyone, an employee gets only themselves. */
export const GET = route(async () => {
  const session = await requireSession();
  return json({ employees: await listEmployeesFor(session) });
});
