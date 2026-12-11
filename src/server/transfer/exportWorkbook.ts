import ExcelJS from "exceljs";
import { DATASET_META, DATASETS, type Dataset, type ExportRange } from "@/lib/dataTransfer";
import { ROLE_LABEL } from "@/lib/permissions";
import { metricValues } from "@/lib/reportConfig";
import type { Report, ReportKind, Session } from "@/types/sales";
import { floorsCollection, usersCollection } from "../db";
import { listFloorsFor } from "../floors";
import type { UserDoc } from "../models";
import { listReports } from "../reports";
import { viewableFilter } from "../users";
import { ABOUT_SHEET, ALL_FLOORS_LABEL, EMPLOYEE_COLUMNS, FLOOR_COLUMNS, FLOOR_SEPARATOR, FOCUS_LABEL, REPORT_COLUMNS, reportMetricColumns } from "./sheets";

export interface ExportRequest {
  datasets: readonly Dataset[];
  /** Limits the report sheets to these days (inclusive). Floors and employees are always complete. */
  range?: ExportRange;
}

export interface ExportedWorkbook {
  buffer: Buffer;
  /** Rows written per sheet, for the summary in the email. */
  counts: Partial<Record<Dataset, number>>;
}

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F4BC0" } };

function addSheet(workbook: ExcelJS.Workbook, name: string, headers: string[], rows: ExcelJS.CellValue[][], widths: number[], textColumns: number[] = []) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = headers.map((header, i) => ({ header, width: widths[i] ?? 16 }));
  // Text columns first, so a date such as 2026-12-01 or a number-like name isn't turned into something else by Excel.
  for (const col of textColumns) sheet.getColumn(col + 1).numFmt = "@";
  for (const row of rows) sheet.addRow(row);
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = HEADER_FILL;
  header.alignment = { vertical: "middle" };
  header.height = 22;
  if (headers.length > 0) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return sheet;
}

/**
 * Builds the workbook for what `session` is allowed to see: the same floors, people and reports the screens show,
 * never more. Credentials, invitation links and codes are never written.
 */
export async function buildWorkbook(session: Session, request: ExportRequest): Promise<ExportedWorkbook> {
  const wanted = DATASETS.filter((d) => request.datasets.includes(d));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CUS Sales Desk";
  workbook.created = new Date();
  const counts: Partial<Record<Dataset, number>> = {};

  const floorDocs = await (await floorsCollection()).find(session.allFloors ? {} : { _id: { $in: session.floorIds } }).toArray();
  const floorName = new Map(floorDocs.map((f) => [f._id, f.name]));
  const floorsOf = (u: Pick<UserDoc, "allFloors" | "floorIds">) =>
    u.allFloors ? ALL_FLOORS_LABEL : u.floorIds.map((id) => floorName.get(id)).filter(Boolean).join(`${FLOOR_SEPARATOR} `);

  // The About sheet goes first, so it is added now and filled in once the counts are known.
  const about = workbook.addWorksheet(ABOUT_SHEET);

  if (wanted.includes("floors")) {
    const floors = await listFloorsFor(session);
    counts.floors = floors.length;
    addSheet(workbook, DATASET_META.floors.sheet, [FLOOR_COLUMNS.name, FLOOR_COLUMNS.people], floors.map((f) => [f.name, f.people]), [32, 10]);
  }

  if (wanted.includes("employees")) {
    const users = await (await usersCollection()).find(viewableFilter(session)).toArray();
    users.sort((a, b) => a.name.localeCompare(b.name));
    counts.employees = users.length;
    const sheet = addSheet(
      workbook,
      DATASET_META.employees.sheet,
      Object.values(EMPLOYEE_COLUMNS),
      users.map((u) => [
        u.name,
        u.email,
        ROLE_LABEL[u.role],
        floorsOf(u),
        u.focus ? FOCUS_LABEL[u.focus] : "",
        u.status[0].toUpperCase() + u.status.slice(1),
        u.lastLoginAt,
        u.createdAt,
      ]),
      [26, 34, 14, 34, 16, 11, 20, 20],
      [0, 1],
    );
    sheet.getColumn(7).numFmt = "yyyy-mm-dd hh:mm";
    sheet.getColumn(8).numFmt = "yyyy-mm-dd hh:mm";
  }

  const kinds = (["calling", "lead_generation"] as const).filter((k) => wanted.includes(k));
  if (kinds.length > 0) {
    const from = request.range?.from ?? undefined;
    const to = request.range?.to ?? undefined;
    const perKind = await Promise.all(kinds.map(async (kind) => [kind, await listReports(session, { kind, from, to })] as const));

    // Who filed each report, to write their current name and email (the stored name only matters once the account is gone).
    const ids = [...new Set(perKind.flatMap(([, reports]) => reports.map((r) => r.employeeId)))];
    const people = new Map((await (await usersCollection()).find({ _id: { $in: ids } }).toArray()).map((u) => [u._id, u]));

    for (const [kind, reports] of perKind) {
      counts[kind] = reports.length;
      addReportSheet(workbook, kind, reports, people);
    }
  }

  fillAbout(about, session, wanted, counts, request.range);
  return { buffer: Buffer.from(await workbook.xlsx.writeBuffer()), counts };
}

function addReportSheet(workbook: ExcelJS.Workbook, kind: ReportKind, reports: Report[], people: Map<string, UserDoc>) {
  const metrics = reportMetricColumns(kind);
  const headers = [REPORT_COLUMNS.date, REPORT_COLUMNS.employee, REPORT_COLUMNS.email, ...metrics.map((m) => m.label), REPORT_COLUMNS.submitted, REPORT_COLUMNS.edited, REPORT_COLUMNS.editedBy];
  const rows = reports.map((r) => {
    const person = people.get(r.employeeId);
    const values = metricValues(r);
    return [
      r.date,
      person?.name ?? r.employeeName ?? "",
      person?.email ?? "",
      ...metrics.map((m) => values[m.id] ?? 0),
      new Date(r.submittedAt),
      r.updatedAt ? new Date(r.updatedAt) : null,
      r.updatedBy ?? "",
    ];
  });
  const sheet = addSheet(workbook, DATASET_META[kind].sheet, headers, rows, [12, 26, 34, ...metrics.map(() => 16), 20, 20, 20], [0]);
  const firstDate = 3 + metrics.length + 1;
  sheet.getColumn(firstDate).numFmt = "yyyy-mm-dd hh:mm";
  sheet.getColumn(firstDate + 1).numFmt = "yyyy-mm-dd hh:mm";
  metrics.forEach((m, i) => {
    if (m.money) sheet.getColumn(4 + i).numFmt = "#,##0";
  });
}

function fillAbout(sheet: ExcelJS.Worksheet, session: Session, wanted: readonly Dataset[], counts: Partial<Record<Dataset, number>>, range?: ExportRange) {
  sheet.columns = [{ width: 24 }, { width: 70 }];
  const rows: Array<[string, string]> = [
    ["Exported from", "CUS Sales Desk"],
    ["Exported at", new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"],
    ["Covers", session.allFloors ? "Every floor" : "The floors of the person who exported it"],
    ["Report days", range?.from || range?.to ? `${range.from ?? "the start"} to ${range.to ?? "today"}` : "All"],
    ...wanted.map((d): [string, string] => [DATASET_META[d].label, `${counts[d] ?? 0} rows`]),
    ["", ""],
    ["Importing", "Open the Data page and choose this file. Rows are matched by floor name, email address, and (for reports) employee, kind and date."],
    ["", "Imported people arrive as invited: send them an invitation from the Users page."],
  ];
  for (const [a, b] of rows) sheet.addRow([a, b]);
  sheet.getColumn(1).font = { bold: true };
  sheet.getColumn(2).alignment = { wrapText: true, vertical: "top" };
}
