import type { ISODate } from "@/types/sales";

/** This browser's calendar date. Only a stopgap: the app's real "today" comes from the server (see `useToday`). */
export const localToday = (): ISODate => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const DAY_MS = 86_400_000;

function toUtc(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUtc(a) - toUtc(b)) / DAY_MS);
}

export function isWeekend(date: ISODate): boolean {
  const dow = new Date(toUtc(date)).getUTCDay();
  return dow === 0 || dow === 6;
}

/** Every calendar date from `from` to `to` inclusive. */
export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: ISODate): ISODate {
  const dow = new Date(toUtc(date)).getUTCDay();
  return addDays(date, -((dow + 6) % 7));
}

export function startOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-01`;
}

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts });

const shortFmt = fmt({ month: "short", day: "numeric" });
const mediumFmt = fmt({ month: "short", day: "numeric", year: "numeric" });
const longFmt = fmt({ weekday: "long", month: "long", day: "numeric", year: "numeric" });
const monthFmt = fmt({ month: "long", year: "numeric" });
const weekdayFmt = fmt({ weekday: "short" });
// Timestamps are instants, so they render in the viewer's local zone.
const stampFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export const formatShort = (d: ISODate) => shortFmt.format(toUtc(d));
export const formatMedium = (d: ISODate) => mediumFmt.format(toUtc(d));
export const formatLong = (d: ISODate) => longFmt.format(toUtc(d));
export const formatMonth = (d: ISODate) => monthFmt.format(toUtc(d));
export const formatWeekday = (d: ISODate) => weekdayFmt.format(toUtc(d));

export function formatDateTime(iso: string): string {
  return stampFmt.format(new Date(iso));
}
