import { requireAdmin, requireSession } from "@/server/auth";
import { todayInAppTimezone } from "@/server/clock";
import { ApiError, json, readJson, route } from "@/server/http";
import { deleteReport, findReport, updateReportMetrics } from "@/server/reports";
import { updateReportBody } from "@/server/validation";

type Ctx = RouteContext<"/api/reports/[id]">;

export const GET = route<Ctx>(async (_request, ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const report = await findReport(id);
  // Same answer for "missing" and "someone else's", so ids can't be probed.
  if (!report || (session.role === "employee" && report.employeeId !== session.userId)) {
    throw new ApiError(404, "Report not found.");
  }
  return json({ report });
});

/**
 * PATCH { metrics }: correct a report's numbers; records who edited and when.
 * Admins can edit anyone's report from any day. Everyone else can only edit their own report for today.
 */
export const PATCH = route<Ctx>(async (request, ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const body = await readJson(request, updateReportBody);

  if (session.role !== "admin") {
    const report = await findReport(id);
    // Someone else's report looks exactly like a missing one.
    if (!report || report.employeeId !== session.userId) throw new ApiError(404, "Report not found.");
    if (report.date !== todayInAppTimezone()) {
      throw new ApiError(403, "You can only edit your own report for today. Ask an admin to correct earlier days.");
    }
  }
  return json({ report: await updateReportMetrics(id, body.metrics, session.name) });
});

export const DELETE = route<Ctx>(async (_request, ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await deleteReport(id);
  return json({ ok: true });
});
