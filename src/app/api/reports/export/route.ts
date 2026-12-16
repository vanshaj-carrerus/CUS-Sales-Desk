import ExcelJS from "exceljs";
import { z } from "zod";
import { XLSX_MIME } from "@/lib/dataTransfer";
import { requireSession } from "@/server/auth";
import { readJson, route } from "@/server/http";

const cell = z.union([z.string().max(300), z.number()]);

/** A table the Reports page built from the filters on screen. It only repeats what that person could already see. */
const exportBody = z.strictObject({
  sheetName: z.string().max(60),
  headers: z.array(z.string().max(80)).min(1).max(40),
  rows: z.array(z.array(cell).max(40)).max(50_000),
  moneyColumns: z.array(z.number().int().min(0).max(39)).max(40),
  totals: z.array(cell).max(40).optional(),
});

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F4BC0" } };

/** POST { sheetName, headers, rows, moneyColumns, totals? } → an .xlsx of exactly that table. */
export const POST = route(async (request) => {
  await requireSession();
  const body = await readJson(request, exportBody);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CUS Sales Desk";
  workbook.created = new Date();
  const name = body.sheetName.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Reports";
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = body.headers.map((header, i) => ({ header, width: i < 3 ? 24 : 14 }));
  // Everything that isn't a number stays text, so a date such as 2026-12-01 isn't turned into something else.
  body.rows.forEach((row) => sheet.addRow(row));
  for (const col of body.moneyColumns) if (col < body.headers.length) sheet.getColumn(col + 1).numFmt = "$#,##0";

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = HEADER_FILL;
  header.alignment = { vertical: "middle" };
  header.height = 22;
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: body.headers.length } };
  if (body.totals) sheet.addRow(body.totals).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: { "Content-Type": XLSX_MIME, "Cache-Control": "no-store" },
  });
});
