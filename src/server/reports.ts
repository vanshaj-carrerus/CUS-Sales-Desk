import type { Filter } from "mongodb";
import { canViewPerson, personOf, sharesFloor } from "@/lib/permissions";
import type { Report, ReportKind, Session } from "@/types/sales";
import { reportsCollection, usersCollection } from "./db";
import { ApiError, isDuplicateKey } from "./http";
import { reportId, toReport, type ReportDoc } from "./models";
import { personOfDoc, viewableFilter } from "./users";
import { parseMetrics, type CreateReportBody } from "./validation";

export interface ReportQuery {
  employeeId?: string;
  kind?: ReportKind;
  from?: string;
  to?: string;
}

const hasEveryFloor = (session: Session) => session.role === "admin" && session.allFloors;

/**
 * Whose reports this person may read: everyone's for an admin with every floor, their own for an employee, and
 * for the rest the people on their floors (`viewableFilter`) plus the reports of deleted accounts that were on them.
 * Returns null when there is nothing to narrow down.
 */
async function visibleTo(session: Session): Promise<Filter<ReportDoc> | null> {
  if (hasEveryFloor(session)) return null;
  if (session.role === "employee") return { employeeId: session.userId };
  const ids = await (await usersCollection()).find(viewableFilter(session), { projection: { _id: 1 } }).map((u) => u._id).toArray();
  return { $or: [{ employeeId: { $in: ids } }, { orphanFloorIds: { $in: session.floorIds } }] };
}

/** Newest day first, then by employee: the same order the UI tables expect. Only reports `session` is allowed to see. */
export async function listReports(session: Session, query: ReportQuery = {}): Promise<Report[]> {
  const reports = await reportsCollection();
  const filters: Filter<ReportDoc>[] = [];
  const scope = await visibleTo(session);
  if (scope) filters.push(scope);
  if (query.employeeId) filters.push({ employeeId: query.employeeId });
  if (query.kind) filters.push({ kind: query.kind });
  if (query.from || query.to) {
    filters.push({ date: { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) } });
  }
  const docs = await reports.find(filters.length ? { $and: filters } : {}).sort({ date: -1, employeeId: 1 }).toArray();
  return docs.map(toReport);
}

/** One report, or a 404 when it doesn't exist *or* isn't this person's to see, so ids can't be probed. */
export async function findReportFor(session: Session, id: string): Promise<Report> {
  const doc = await (await reportsCollection()).findOne({ _id: id });
  if (!doc || !(await canSee(session, doc))) throw new ApiError(404, "Report not found.");
  return toReport(doc);
}

async function canSee(session: Session, doc: ReportDoc): Promise<boolean> {
  if (hasEveryFloor(session) || doc.employeeId === session.userId) return true;
  if (session.role === "employee") return false;
  const person = await (await usersCollection()).findOne({ _id: doc.employeeId });
  // Account gone: the report carries the floors the person was on.
  if (!person) return sharesFloor(session.floorIds, doc.orphanFloorIds ?? []);
  return canViewPerson(personOf(session), personOfDoc(person));
}

/**
 * Who `session` may file a report for, as the account that will own it. Yourself always; for admins and team
 * leaders also an active person they can see. Anything else looks like a missing person.
 */
export async function reportOwnerFor(session: Session, employeeId: string | undefined): Promise<{ id: string; name: string }> {
  if (!employeeId || employeeId === session.userId) return { id: session.userId, name: session.name };
  if (session.role === "employee") throw new ApiError(403, "You can only submit reports for yourself.");
  const person = await (await usersCollection()).findOne({ _id: employeeId });
  if (!person || person.status !== "active" || !canViewPerson(personOf(session), personOfDoc(person))) {
    throw new ApiError(404, "That person isn't on your floors.");
  }
  return { id: person._id, name: person.name };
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
