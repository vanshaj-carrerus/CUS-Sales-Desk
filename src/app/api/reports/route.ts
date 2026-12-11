import { requireSession } from "@/server/auth";
import { ApiError, json, readJson, readQuery, route } from "@/server/http";
import { createReport, listReports } from "@/server/reports";
import { createReportBody, listReportsQuery } from "@/server/validation";

/**
 * GET ?from=&to=&employeeId=&kind=
 * Admins see everyone's reports. Employees only ever get their own, whatever they ask for.
 */
export const GET = route(async (request) => {
  const session = await requireSession();
  const query = readQuery(request, listReportsQuery);

  if (session.role === "employee") {
    if (query.employeeId && query.employeeId !== session.userId) {
      throw new ApiError(403, "You can only view your own reports.");
    }
    query.employeeId = session.userId;
  }
  return json({ reports: await listReports(query) });
});

/** Anyone signed in (employee or admin) files their own daily report, calling or lead generation. One per kind and day; a second one is a 409. */
export const POST = route(async (request) => {
  const { userId: employeeId, name, owner } = await requireSession();
  if (owner) throw new ApiError(403, "The owner account doesn't file reports.");
  const body = await readJson(request, createReportBody);
  if (body.employeeId && body.employeeId !== employeeId) {
    throw new ApiError(403, "You can only submit reports for yourself.");
  }
  return json({ report: await createReport(employeeId, name, body) }, { status: 201 });
});
