import { requireAdmin } from "@/server/auth";
import { XLSX_MIME } from "@/lib/dataTransfer";
import { todayInAppTimezone } from "@/server/clock";
import { ApiError, readQuery, route } from "@/server/http";
import { buildWorkbook } from "@/server/transfer/exportWorkbook";
import { exportQuery } from "@/server/validation";

/**
 * GET ?datasets=floors,employees,calling,lead_generation&from=&to=
 * Downloads an Excel workbook with the chosen data. What's in it is only what the admin can see on their floors;
 * `from` / `to` narrow the report sheets to those days.
 */
export const GET = route(async (request) => {
  const session = await requireAdmin();
  const query = readQuery(request, exportQuery);
  if (query.from && query.to && query.from > query.to) throw new ApiError(400, "The start date is after the end date.");

  const { buffer } = await buildWorkbook(session, { datasets: query.datasets, range: { from: query.from ?? null, to: query.to ?? null } });
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="cus-sales-desk-${todayInAppTimezone()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
