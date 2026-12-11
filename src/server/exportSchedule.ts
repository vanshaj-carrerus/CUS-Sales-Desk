import { DATASET_META, DATASETS, FREQUENCY_META, XLSX_MIME, type ExportRange, type ExportSchedule, type ScheduleFrequency } from "@/lib/dataTransfer";
import { addDays } from "@/lib/dates";
import type { Session } from "@/types/sales";
import { systemSettingsCollection, usersCollection } from "./db";
import { todayInAppTimezone } from "./clock";
import { ApiError } from "./http";
import { exportEmail, sendMail } from "./mail";
import { toSession, type ExportScheduleDoc } from "./models";
import { ownerDoc } from "./owner";
import { buildWorkbook } from "./transfer/exportWorkbook";

/**
 * Emailing the workbook to the admins on a schedule. The hosting platform calls `/api/cron/export` once a day
 * (see vercel.json); `runScheduledExport` decides whether today is a send day, claims the day so it is only ever
 * sent once even if the cron fires twice, and sends each admin a workbook limited to the floors they can see.
 */

const ID = "export-schedule" as const;

const DEFAULTS: Omit<ExportScheduleDoc, "_id" | "updatedAt" | "updatedBy"> = {
  enabled: false,
  frequency: "weekly",
  datasets: [...DATASETS],
  reportRange: "period",
  lastRunDate: null,
  lastRunAt: null,
  lastSent: 0,
  lastFailed: 0,
};

async function loadDoc(): Promise<ExportScheduleDoc> {
  const doc = await (await systemSettingsCollection()).findOne({ _id: ID });
  return doc ?? { _id: ID, ...DEFAULTS, updatedAt: new Date(0), updatedBy: null };
}

/** Everyone who gets the email: the active admins, and the owner (who isn't in the database). */
async function recipients() {
  const admins = await (await usersCollection()).find({ role: "admin", status: "active" }).toArray();
  const owner = ownerDoc();
  return owner && !admins.some((a) => a.email === owner.email) ? [...admins, owner] : admins;
}

export async function getSchedule(): Promise<ExportSchedule> {
  const doc = await loadDoc();
  return {
    enabled: doc.enabled,
    frequency: doc.frequency,
    datasets: doc.datasets,
    reportRange: doc.reportRange,
    lastRun: doc.lastRunAt ? { at: doc.lastRunAt.toISOString(), sent: doc.lastSent, failed: doc.lastFailed } : null,
    recipients: (await recipients()).length,
  };
}

export async function saveSchedule(actor: Session, input: Pick<ExportSchedule, "enabled" | "frequency" | "datasets" | "reportRange">): Promise<ExportSchedule> {
  // It is one setting for everybody, and it reaches every admin, so it isn't for an admin who only sees some floors.
  if (!actor.allFloors) throw new ApiError(403, "Only an admin with access to every floor can change the emailed export.");
  const datasets = DATASETS.filter((d) => input.datasets.includes(d));
  if (datasets.length === 0) throw new ApiError(400, "Choose at least one kind of data to send.");
  await (await systemSettingsCollection()).updateOne(
    { _id: ID },
    {
      $set: { enabled: input.enabled, frequency: input.frequency, datasets, reportRange: input.reportRange, updatedAt: new Date(), updatedBy: actor.name },
      $setOnInsert: { lastRunDate: null, lastRunAt: null, lastSent: 0, lastFailed: 0 },
    },
    { upsert: true },
  );
  return getSchedule();
}

// --------------------------------------------------------------------------
// When, and what period
// --------------------------------------------------------------------------

const daysSinceMonday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Is `today` a day this schedule sends on? Weekly goes out on Monday, monthly on the 1st. */
export function isSendDay(frequency: ScheduleFrequency, today: string): boolean {
  if (frequency === "weekly") return daysSinceMonday(today) === 0;
  if (frequency === "monthly") return today.endsWith("-01");
  return true;
}

/** The most recent finished day, week (Monday to Sunday) or month. On a send day that is the one just ended. */
export function lastFinishedPeriod(frequency: ScheduleFrequency, today: string): { from: string; to: string } {
  if (frequency === "daily") {
    const y = addDays(today, -1);
    return { from: y, to: y };
  }
  if (frequency === "weekly") {
    const monday = addDays(today, -daysSinceMonday(today));
    return { from: addDays(monday, -7), to: addDays(monday, -1) };
  }
  const to = addDays(`${today.slice(0, 8)}01`, -1);
  return { from: `${to.slice(0, 8)}01`, to };
}

function describeRange(range: ExportRange): string {
  if (!range.from && !range.to) return "all reports to date";
  return range.from === range.to ? `reports for ${range.from}` : `reports from ${range.from} to ${range.to}`;
}

// --------------------------------------------------------------------------
// Sending
// --------------------------------------------------------------------------

interface Recipient {
  name: string;
  email: string;
  session: Session;
}

async function sendTo(people: Recipient[], schedule: Pick<ExportScheduleDoc, "datasets" | "frequency" | "reportRange">, today: string) {
  const range: ExportRange = schedule.reportRange === "all" ? { from: null, to: null } : lastFinishedPeriod(schedule.frequency, today);
  const covers = describeRange(range);
  const filename = `cus-sales-desk-${today}.xlsx`;
  // Admins with every floor get the same workbook, so it is built once.
  const everyFloor = new Map<string, ReturnType<typeof buildWorkbook>>();
  let sent = 0;
  let failed = 0;

  for (const person of people) {
    try {
      const key = person.session.allFloors ? "all" : person.session.userId;
      let pending = everyFloor.get(key);
      if (!pending) everyFloor.set(key, (pending = buildWorkbook(person.session, { datasets: schedule.datasets, range })));
      const { buffer, counts } = await pending;
      await sendMail({
        to: person.email,
        ...exportEmail({
          name: person.name,
          filename,
          covers,
          summary: schedule.datasets.map((d) => `${DATASET_META[d].label}: ${(counts[d] ?? 0).toLocaleString("en-US")}`),
          floorsNote: person.session.allFloors ? null : "This file only includes the floors you are on.",
        }),
        attachments: [{ filename, content: buffer, contentType: XLSX_MIME }],
      });
      sent++;
    } catch (err) {
      failed++;
      console.error(`[export] couldn't send the scheduled export to admin ${person.session.userId}:`, err instanceof Error ? err.message : err);
    }
  }
  return { sent, failed };
}

/**
 * Called by the daily cron. Does nothing unless the schedule is on and today is a send day, and sends at most once
 * per day. If nothing could be sent at all (say, the mail login is wrong) the day isn't used up, so the next call retries.
 */
export async function runScheduledExport(): Promise<{ ran: boolean; reason?: string; sent?: number; failed?: number }> {
  const doc = await loadDoc();
  if (!doc.enabled) return { ran: false, reason: "The emailed export is switched off." };
  const today = todayInAppTimezone();
  if (!isSendDay(doc.frequency, today)) return { ran: false, reason: `Not a send day (${FREQUENCY_META[doc.frequency].when}).` };

  const settings = await systemSettingsCollection();
  const claimed = await settings.findOneAndUpdate({ _id: ID, enabled: true, lastRunDate: { $ne: today } }, { $set: { lastRunDate: today } }, { returnDocument: "before" });
  if (!claimed) return { ran: false, reason: "Today's export was already sent." };

  const people = (await recipients()).map((u) => ({ name: u.name, email: u.email, session: toSession(u) }));
  const { sent, failed } = await sendTo(people, doc, today);
  await settings.updateOne(
    { _id: ID },
    { $set: { lastRunAt: new Date(), lastSent: sent, lastFailed: failed, ...(sent === 0 && failed > 0 ? { lastRunDate: claimed.lastRunDate } : {}) } },
  );
  return { ran: true, sent, failed };
}

/** Emails the signed-in admin the workbook the schedule would send them (its settings, for the latest finished period), whatever the day. */
export async function sendTestExport(actor: Session): Promise<void> {
  const doc = await loadDoc();
  const result = await sendTo([{ name: actor.name, email: actor.email, session: actor }], doc, todayInAppTimezone());
  if (result.sent === 0) throw new ApiError(502, "The email couldn't be sent. Check the mail settings (EMAIL_USER and EMAIL_PASS), then try again.");
}
