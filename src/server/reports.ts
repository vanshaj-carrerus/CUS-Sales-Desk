import type { Filter } from "mongodb";
import type { Report, ReportKind } from "@/types/sales";
import { reportsCollection } from "./db";
import { ApiError, isDuplicateKey } from "./http";
import { reportId, toReport, type ReportDoc } from "./models";
import { parseMetrics, type CreateReportBody } from "./validation";

export interface ReportQuery {
  employeeId?: string;
  kind?: ReportKind;
  from?: string;
  to?: string;
}

/** Newest day first, then by employee: the same order the UI tables expect. */
export async function listReports(query: ReportQuery = {}): Promise<Report[]> {
  const reports = await reportsCollection();
  const filter: Filter<ReportDoc> = {};
  if (query.employeeId) filter.employeeId = query.employeeId;
  if (query.kind) filter.kind = query.kind;
  if (query.from || query.to) {
    filter.date = { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) };
  }
  const docs = await reports.find(filter).sort({ date: -1, employeeId: 1 }).toArray();
  return docs.map(toReport);
}

export async function findReport(id: string): Promise<Report | null> {
  const reports = await reportsCollection();
  const doc = await reports.findOne({ _id: id });
  return doc ? toReport(doc) : null;
}

/** The unique `_id` is what stops a second report for the same employee, kind and day, even under concurrent submits. */
export async function createReport(employeeId: string, employeeName: string, input: CreateReportBody): Promise<Report> {
  const reports = await reportsCollection();
  const doc = {
    _id: reportId(input.kind, input.date, employeeId),
    kind: input.kind,
    employeeId,
    employeeName,
    date: input.date,
    metrics: input.metrics,
    submittedAt: new Date(),
    updatedAt: null,
    updatedBy: null,
  } as ReportDoc;
  try {
    await reports.insertOne(doc);
  } catch (err) {
    if (isDuplicateKey(err)) throw new ApiError(409, "A report for this date has already been submitted.");
    throw err;
  }
  return toReport(doc);
}

export async function updateReportMetrics(id: string, metrics: unknown, editedBy: string): Promise<Report> {
  const reports = await reportsCollection();
  const existing = await reports.findOne({ _id: id });
  if (!existing) throw new ApiError(404, "Report not found.");

  const parsed = parseMetrics(existing.kind, metrics);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiError(400, issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message);
  }

  // `kind` came from the stored document, so the validated metrics match it; TypeScript can't see that link.
  const set = { metrics: parsed.data, updatedAt: new Date(), updatedBy: editedBy } as Partial<ReportDoc>;
  const updated = await reports.findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: "after" });
  if (!updated) throw new ApiError(404, "Report not found.");
  return toReport(updated);
}

export async function deleteReport(id: string): Promise<void> {
  const reports = await reportsCollection();
  const { deletedCount } = await reports.deleteOne({ _id: id });
  if (deletedCount === 0) throw new ApiError(404, "Report not found.");
}
