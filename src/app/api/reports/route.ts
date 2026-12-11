import { requireSession } from "@/server/auth";
import { ApiError, json, readJson, readQuery, route } from "@/server/http";
import { createReport, listReports, reportOwnerFor } from "@/server/reports";
import { createReportBody, listReportsQuery } from "@/server/validation";

/**
 * GET ?from=&to=&employeeId=&kind=
 * Admins with every floor see everyone's reports; other admins and team leaders those of the people on their
 * floors; an employee only their own, whatever they ask for.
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
  return json({ reports: await listReports(session, query) });
});

/**
 * Files a daily report, calling or lead generation: your own, or (admins and team leaders) one for anyone on
 * your floors via `employeeId`. One per person, kind and day; a second one is a 409.
 */
export const POST = route(async (request) => {
  const session = await requireSession();
  if (session.owner) throw new ApiError(403, "This account doesn't file reports.");
  const body = await readJson(request, createReportBody);
  const owner = await reportOwnerFor(session, body.employeeId);
  return json({ report: await createReport(owner.id, owner.name, body) }, { status: 201 });
});
