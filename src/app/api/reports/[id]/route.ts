import { requireSession } from "@/server/auth";
import { ApiError, json, readJson, route } from "@/server/http";
import { deleteReport, findReportFor, updateReportMetrics } from "@/server/reports";
import { updateReportBody } from "@/server/validation";

type Ctx = RouteContext<"/api/reports/[id]">;

export const GET = route<Ctx>(async (_request, ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  // 404 for "missing" and for "not yours to see" alike.
  return json({ report: await findReportFor(session, id) });
});

/**
 * PATCH { metrics }: correct a report's numbers; records who edited and when.
 * Admins can edit any report they can see, from any day. Everyone else can edit their own reports, from any day.
 */
export const PATCH = route<Ctx>(async (request, ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const body = await readJson(request, updateReportBody);

  const report = await findReportFor(session, id);
  if (session.role !== "admin") {
    if (report.employeeId !== session.userId) throw new ApiError(403, "Only an admin can edit someone else's report.");
  }
  return json({ report: await updateReportMetrics(id, body.metrics, session.name) });
});

/** Admins delete any report they can see; everyone else only their own. */
export const DELETE = route<Ctx>(async (_request, ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const report = await findReportFor(session, id);
  if (session.role !== "admin" && report.employeeId !== session.userId) {
    throw new ApiError(403, "Only an admin can delete someone else's report.");
  }
  await deleteReport(id);
  return json({ ok: true });
});
