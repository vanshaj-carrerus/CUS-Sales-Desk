import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { MongoBulkWriteError } from "mongodb";
import { z } from "zod";
import { DATASET_META, DATASETS, IMPORT_LIMITS, type Dataset, type ImportCounts, type ImportResult, type ImportRowError } from "@/lib/dataTransfer";
import { EMPLOYEE_COLORS, initialsFor } from "@/lib/employees";
import { assignableRoles, canGrantAllFloors, canViewPerson, personOf } from "@/lib/permissions";
import type { ReportKind, Session } from "@/types/sales";
import { floorsCollection, reportsCollection, usersCollection } from "../db";
import { ApiError } from "../http";
import { BLANK_USER, floorNameKey, reportId, type FloorDoc, type ReportDoc, type UserDoc } from "../models";
import { isOwnerEmail } from "../owner";
import { personOfDoc } from "../users";
import { parseMetrics, reportDate } from "../validation";
import { ALL_FLOORS_LABEL, EMPLOYEE_COLUMNS, FLOOR_COLUMNS, FLOOR_SEPARATOR, normalizeHeader, parseFocus, parseRole, REPORT_COLUMNS, reportMetricColumns } from "./sheets";

export interface ImportOptions {
  datasets: readonly Dataset[];
  /** Replace reports that already exist (same person, kind and day). Without it they are left as they are. */
  overwrite: boolean;
  /** Check everything and report what would happen, but write nothing. */
  dryRun: boolean;
}

const MAX_RECORDED_ERRORS = 200;
const CHUNK = 500;

// --------------------------------------------------------------------------
// Reading the workbook
// --------------------------------------------------------------------------

function cellText(v: ExcelJS.CellValue | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v !== "object") return "";
  if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
  if ("formula" in v || "sharedFormula" in v) return cellText((v as { result?: ExcelJS.CellValue }).result);
  if ("text" in v) return cellText(v.text as ExcelJS.CellValue); // a hyperlink: its label
  return ""; // an error value such as #N/A
}

/** A date cell may hold a real date or the text `YYYY-MM-DD`. */
function cellDay(v: ExcelJS.CellValue | undefined): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  // A day typed into a cell that Excel treats as a number: days since 1899-12-30.
  if (typeof v === "number" && v >= 20_000 && v < 80_000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  return cellText(v);
}

function cellMoment(v: ExcelJS.CellValue | undefined): Date | null {
  const text = v instanceof Date ? v.toISOString() : cellText(v);
  if (!text) return null;
  const d = new Date(text.includes("T") || v instanceof Date ? text : text.replace(" ", "T") + "Z");
  const now = Date.now();
  return Number.isNaN(d.getTime()) || d.getTime() > now + 86_400_000 ? null : d;
}

interface SheetRow {
  /** The row number Excel shows. */
  row: number;
  raw: (header: string) => ExcelJS.CellValue | undefined;
  text: (header: string) => string;
}

interface ReadSheet {
  has: (header: string) => boolean;
  rows: SheetRow[];
}

function readSheet(sheet: ExcelJS.Worksheet): ReadSheet {
  const columns = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, col) => {
    const key = normalizeHeader(cellText(cell.value));
    if (key && !columns.has(key)) columns.set(key, col);
  });
  const rows: SheetRow[] = [];
  for (let n = 2; n <= sheet.rowCount; n++) {
    const row = sheet.getRow(n);
    let blank = true;
    row.eachCell((cell) => {
      if (cellText(cell.value) !== "") blank = false;
    });
    if (blank) continue;
    const raw = (header: string) => {
      const col = columns.get(normalizeHeader(header));
      return col ? row.getCell(col).value : undefined;
    };
    rows.push({ row: n, raw, text: (header) => cellText(raw(header)) });
  }
  return { has: (header) => columns.has(normalizeHeader(header)), rows };
}

// --------------------------------------------------------------------------
// The import
// --------------------------------------------------------------------------

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ");

class Run {
  errors: ImportRowError[] = [];
  errorCount = 0;
  counts = new Map<Dataset, ImportCounts & { found: boolean }>();

  constructor(readonly datasets: readonly Dataset[]) {
    for (const d of datasets) this.counts.set(d, { created: 0, updated: 0, skipped: 0, failed: 0, found: false });
  }

  of(dataset: Dataset) {
    return this.counts.get(dataset)!;
  }

  fail(dataset: Dataset, row: number, message: string) {
    this.of(dataset).failed += row > 0 ? 1 : 0;
    this.errorCount++;
    if (this.errors.length < MAX_RECORDED_ERRORS) this.errors.push({ dataset, row, message });
  }
}

/**
 * Reads the workbook and brings its floors, people and reports in, within what `actor` is allowed to do:
 *   - People are created as *invited* (no password, no email sent): the admin sends invitations from the Users page.
 *     People who already exist (same email) are never changed, so an import can't alter roles, floors or access.
 *   - People can only be given a role and floors the actor could give them by hand, and only floors the actor is on.
 *   - Reports can only be brought in for people the actor can see, and are checked like a report filed by hand.
 * Rows with a problem are listed and skipped; the rest go in. With `dryRun` nothing is written.
 */
export async function importWorkbook(actor: Session, bytes: Buffer, options: ImportOptions): Promise<ImportResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  } catch {
    throw new ApiError(400, "That doesn't look like a valid .xlsx file. Export one from this page and use it as the starting point.");
  }

  const datasets = DATASETS.filter((d) => options.datasets.includes(d));
  const run = new Run(datasets);
  const sheetOf = (dataset: Dataset): ReadSheet | null => {
    const wanted = normalizeHeader(DATASET_META[dataset].sheet);
    const sheet = workbook.worksheets.find((s) => normalizeHeader(s.name) === wanted);
    if (!sheet) return null;
    run.of(dataset).found = true;
    if (sheet.rowCount - 1 > IMPORT_LIMITS.maxRows) {
      run.fail(dataset, 0, `This sheet has more than ${IMPORT_LIMITS.maxRows.toLocaleString("en-US")} rows. Split it into smaller files.`);
      return null;
    }
    return readSheet(sheet);
  };
  const requireColumns = (dataset: Dataset, sheet: ReadSheet, headers: string[]): boolean => {
    const missing = headers.filter((h) => !sheet.has(h));
    if (missing.length === 0) return true;
    run.fail(dataset, 0, `The sheet is missing the column${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`);
    run.of(dataset).failed += sheet.rows.length;
    return false;
  };

  const now = new Date();
  // Floors the actor can see by name; grows as floors are imported.
  const allFloorKeys = new Set<string>();
  const visibleFloors = new Map<string, FloorDoc>();
  const floors = await floorsCollection();
  for (const f of await floors.find().toArray()) {
    allFloorKeys.add(f.nameKey);
    if (actor.allFloors || actor.floorIds.includes(f._id)) visibleFloors.set(f.nameKey, f);
  }

  // ---- Floors ----
  if (datasets.includes("floors")) {
    const sheet = sheetOf("floors");
    if (sheet && requireColumns("floors", sheet, [FLOOR_COLUMNS.name])) {
      const fresh: FloorDoc[] = [];
      for (const row of sheet.rows) {
        const name = normalizeName(row.text(FLOOR_COLUMNS.name));
        if (!name) run.fail("floors", row.row, "The floor has no name.");
        else if (name.length > 60) run.fail("floors", row.row, "The floor name is longer than 60 characters.");
        else if (allFloorKeys.has(floorNameKey(name))) run.of("floors").skipped++;
        else {
          const doc: FloorDoc = { _id: randomUUID(), name, nameKey: floorNameKey(name), createdAt: now, updatedAt: now };
          allFloorKeys.add(doc.nameKey);
          visibleFloors.set(doc.nameKey, doc);
          fresh.push(doc);
          run.of("floors").created++;
        }
      }
      if (!options.dryRun && fresh.length > 0) {
        await insertChunks(fresh, (chunk) => floors.insertMany(chunk, { ordered: false }));
        // An admin who isn't on every floor would otherwise lose sight of the floors they just brought in.
        if (!actor.allFloors) {
          await (await usersCollection()).updateOne({ _id: actor.userId }, { $addToSet: { floorIds: { $each: fresh.map((f) => f._id) } }, $set: { updatedAt: now } });
        }
      }
    }
  }

  // ---- Employees ----
  // People created by this import, by email, so the report sheets can refer to them (also in a dry run).
  const planned = new Map<string, UserDoc>();
  if (datasets.includes("employees")) {
    const sheet = sheetOf("employees");
    if (sheet && requireColumns("employees", sheet, [EMPLOYEE_COLUMNS.name, EMPLOYEE_COLUMNS.email, EMPLOYEE_COLUMNS.role, EMPLOYEE_COLUMNS.floors])) {
      const users = await usersCollection();
      const emails = sheet.rows.map((r) => r.text(EMPLOYEE_COLUMNS.email).toLowerCase()).filter(Boolean);
      const taken = new Set((await users.find({ email: { $in: emails } }, { projection: { email: 1 } }).toArray()).map((u) => u.email));
      let colorIndex = await users.countDocuments();
      const seen = new Set<string>();
      const fresh: UserDoc[] = [];

      for (const row of sheet.rows) {
        const fail = (message: string) => run.fail("employees", row.row, message);
        const name = normalizeName(row.text(EMPLOYEE_COLUMNS.name));
        const email = emailSchema.safeParse(row.text(EMPLOYEE_COLUMNS.email));
        if (!email.success) {
          fail("Enter a valid email address.");
          continue;
        }
        if (taken.has(email.data) || isOwnerEmail(email.data)) {
          run.of("employees").skipped++;
          seen.add(email.data);
          continue;
        }
        if (seen.has(email.data)) {
          fail("This email appears more than once in the sheet.");
          continue;
        }
        seen.add(email.data);
        if (!name || name.length > 80) {
          fail(name ? "The name is longer than 80 characters." : "The person has no name.");
          continue;
        }
        const role = parseRole(row.text(EMPLOYEE_COLUMNS.role));
        if (!role) {
          fail("The role must be Admin, Team Leader or Employee.");
          continue;
        }
        if (!assignableRoles(actor).includes(role)) {
          fail("You can't create someone with this role.");
          continue;
        }
        const focus = sheet.has(EMPLOYEE_COLUMNS.focus) ? parseFocus(row.text(EMPLOYEE_COLUMNS.focus)) : null;
        if (focus === undefined) {
          fail(`"${EMPLOYEE_COLUMNS.focus}" must be Calling, Lead generation or empty.`);
          continue;
        }

        const floorText = row.text(EMPLOYEE_COLUMNS.floors);
        let allFloors = false;
        const floorIds: string[] = [];
        let problem: string | null = null;
        if (normalizeHeader(floorText) === ALL_FLOORS_LABEL.toLowerCase()) {
          if (role !== "admin") problem = "Only admins can have access to every floor.";
          else if (!canGrantAllFloors(actor)) problem = "Only an admin with access to every floor can give access to every floor.";
          allFloors = true;
        } else {
          for (const part of floorText.split(new RegExp(`[${FLOOR_SEPARATOR}\\n]`))) {
            const floorName = normalizeName(part);
            if (!floorName) continue;
            const floor = visibleFloors.get(floorNameKey(floorName));
            if (!floor) problem = `The floor "${floorName}" doesn't exist. Add it on the Floors sheet or the Floors page first.`;
            else if (!floorIds.includes(floor._id)) floorIds.push(floor._id);
          }
          if (!problem && floorIds.length === 0) problem = "Choose at least one floor.";
        }
        if (problem) {
          fail(problem);
          continue;
        }

        const doc: UserDoc = {
          ...BLANK_USER,
          _id: randomUUID(),
          email: email.data,
          name,
          initials: initialsFor(name),
          color: EMPLOYEE_COLORS[colorIndex++ % EMPLOYEE_COLORS.length],
          role,
          allFloors,
          floorIds,
          focus,
          status: "invited",
          invitedBy: actor.name,
          createdAt: now,
          updatedAt: now,
        };
        fresh.push(doc);
        planned.set(doc.email, doc);
        run.of("employees").created++;
      }
      if (!options.dryRun) await insertChunks(fresh, (chunk) => users.insertMany(chunk, { ordered: false }));
    }
  }

  // ---- Reports ----
  for (const kind of ["calling", "lead_generation"] as const) {
    if (!datasets.includes(kind)) continue;
    const sheet = sheetOf(kind);
    if (!sheet) continue;
    const metrics = reportMetricColumns(kind);
    // Total generation may be left out (it then follows LinkedIn + Recruiter, as in the form), and so may Pending payments
    // (files exported before it existed): it then counts as 0.
    const required = [REPORT_COLUMNS.date, REPORT_COLUMNS.email, ...metrics.filter((m) => m.id !== "totalGeneration" && m.id !== "pendingPayments").map((m) => m.label)];
    if (!requireColumns(kind, sheet, required)) continue;
    await importReports(actor, kind, sheet, planned, run, options, now);
  }

  const result: ImportResult = { dryRun: options.dryRun, datasets: {}, errors: run.errors, errorCount: run.errorCount };
  for (const d of datasets) result.datasets[d] = run.of(d);
  return result;
}

async function importReports(actor: Session, kind: ReportKind, sheet: ReadSheet, planned: Map<string, UserDoc>, run: Run, options: ImportOptions, now: Date) {
  const metrics = reportMetricColumns(kind);
  const users = await usersCollection();
  const emails = [...new Set(sheet.rows.map((r) => r.text(REPORT_COLUMNS.email).toLowerCase()).filter(Boolean))];
  const people = new Map<string, UserDoc>((await users.find({ email: { $in: emails } }).toArray()).map((u) => [u.email, u]));
  for (const [email, doc] of planned) people.set(email, doc);

  const reports = await reportsCollection();
  const entries: Array<{ row: number; doc: ReportDoc }> = [];
  const seen = new Set<string>();

  for (const row of sheet.rows) {
    const fail = (message: string) => run.fail(kind, row.row, message);
    const date = reportDate.safeParse(cellDay(row.raw(REPORT_COLUMNS.date)));
    if (!date.success) {
      fail(`${REPORT_COLUMNS.date}: ${date.error.issues[0]?.message ?? "not a valid date."}`);
      continue;
    }
    const email = row.text(REPORT_COLUMNS.email).toLowerCase();
    // The export lists reports of deleted accounts by name only. There is nobody to attach them to, so they stay out
    // (counted as already there, so importing your own export doesn't flag them as problems).
    if (!email && row.text(REPORT_COLUMNS.employee)) {
      run.of(kind).skipped++;
      continue;
    }
    const person = people.get(email);
    // Same answer whether the person doesn't exist or isn't visible to the actor, so addresses can't be probed.
    if (!person || !canViewPerson(personOf(actor), personOfDoc(person))) {
      fail(email ? `There is no person with the email ${email} on your floors. Add them on the Employees sheet or the Users page first.` : "The employee's email is empty.");
      continue;
    }

    const raw: Record<string, number> = {};
    let problem: string | null = null;
    for (const m of metrics) {
      const text = row.text(m.label).replace(/[,\s]/g, "");
      if (text === "") {
        if (m.id !== "totalGeneration") raw[m.id] = 0;
        continue;
      }
      const n = Number(text);
      if (Number.isNaN(n)) problem = `${m.label}: "${row.text(m.label)}" isn't a number.`;
      else raw[m.id] = n;
    }
    const parsed = problem ? null : parseMetrics(kind, raw);
    if (parsed && !parsed.success) {
      const issue = parsed.error.issues[0];
      problem = issue.path.length ? `${metrics.find((m) => m.id === issue.path[0])?.label ?? String(issue.path[0])}: ${issue.message}` : issue.message;
    }
    if (problem || !parsed?.success) {
      fail(problem ?? "The numbers aren't valid.");
      continue;
    }

    const id = reportId(kind, date.data, person._id);
    if (seen.has(id)) {
      fail(`${person.name} already has a ${DATASET_META[kind].label.toLowerCase()} row for ${date.data} in this sheet.`);
      continue;
    }
    seen.add(id);
    entries.push({
      row: row.row,
      doc: {
        _id: id,
        kind,
        employeeId: person._id,
        employeeName: person.name,
        date: date.data,
        metrics: parsed.data,
        submittedAt: cellMoment(row.raw(REPORT_COLUMNS.submitted)) ?? now,
        updatedAt: null,
        updatedBy: null,
      } as ReportDoc,
    });
  }

  // Which of them are already there?
  const existing = new Set<string>();
  const ids = entries.map((e) => e.doc._id);
  for (let i = 0; i < ids.length; i += 1000) {
    for (const d of await reports.find({ _id: { $in: ids.slice(i, i + 1000) } }, { projection: { _id: 1 } }).toArray()) existing.add(d._id);
  }

  const toInsert: ReportDoc[] = [];
  const toReplace: ReportDoc[] = [];
  for (const { doc } of entries) {
    if (!existing.has(doc._id)) {
      toInsert.push(doc);
      run.of(kind).created++;
    } else if (options.overwrite) {
      toReplace.push(doc);
      run.of(kind).updated++;
    } else {
      run.of(kind).skipped++;
    }
  }
  if (options.dryRun) return;

  await insertChunks(toInsert, (chunk) => reports.insertMany(chunk, { ordered: false }));
  for (let i = 0; i < toReplace.length; i += CHUNK) {
    await reports.bulkWrite(
      toReplace.slice(i, i + CHUNK).map((doc) => ({
        updateOne: { filter: { _id: doc._id }, update: { $set: { metrics: doc.metrics, updatedAt: now, updatedBy: actor.name } as Partial<ReportDoc> } },
      })),
      { ordered: false },
    );
  }
}

/** Inserts in batches. A record that appeared in the meantime (a duplicate key) is simply left as it is; any other failure is real. */
async function insertChunks<T>(docs: T[], insert: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < docs.length; i += CHUNK) {
    try {
      await insert(docs.slice(i, i + CHUNK));
    } catch (err) {
      const onlyDuplicates = err instanceof MongoBulkWriteError && [err.writeErrors].flat().every((e) => e.code === 11000);
      if (!onlyDuplicates) throw err;
    }
  }
}
