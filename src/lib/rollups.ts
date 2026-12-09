import { addDays, formatMedium, formatMonth, formatShort, startOfMonth, startOfWeek } from "@/lib/dates";
import { metricValues } from "@/lib/reportConfig";
import type { Granularity, ISODate, MetricValues, Report } from "@/types/sales";

/** One table row: a single day, or one employee's totals for a week / month. */
export interface RollupRow {
  /** Stable id for React keys. */
  id: string;
  /** Bucket start date: the day itself, the week's Monday, or the 1st of the month. */
  key: ISODate;
  label: string;
  employeeId: string;
  /** Number of daily reports folded into this row. */
  days: number;
  totals: MetricValues;
  /** Only set for daily rows; weekly / monthly rows are read-only roll-ups. */
  reportId: string | null;
}

export function addValues(a: MetricValues, b: MetricValues): MetricValues {
  const out: MetricValues = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** Summed metrics plus a `reports` count. */
export function sumReports(reports: readonly Report[]): MetricValues {
  const totals = reports.reduce<MetricValues>((acc, r) => addValues(acc, metricValues(r)), {});
  return { ...totals, reports: reports.length };
}

export function bucketKey(date: ISODate, g: Granularity): ISODate {
  if (g === "weekly") return startOfWeek(date);
  if (g === "monthly") return startOfMonth(date);
  return date;
}

export function bucketLabel(key: ISODate, g: Granularity): string {
  if (g === "monthly") return formatMonth(key);
  if (g === "weekly") return `${formatShort(key)} – ${formatMedium(addDays(key, 6))}`;
  return formatMedium(key);
}

/** Groups reports into rows, newest bucket first, employees in the given order within a bucket. */
export function toRows(reports: readonly Report[], g: Granularity, employeeOrder: readonly string[]): RollupRow[] {
  const rows = new Map<string, RollupRow>();
  for (const r of reports) {
    const key = bucketKey(r.date, g);
    const id = `${g}:${key}:${r.employeeId}`;
    const values = metricValues(r);
    const existing = rows.get(id);
    rows.set(
      id,
      existing
        ? { ...existing, days: existing.days + 1, totals: addValues(existing.totals, values) }
        : {
            id,
            key,
            label: bucketLabel(key, g),
            employeeId: r.employeeId,
            days: 1,
            totals: values,
            reportId: g === "daily" ? r.id : null,
          },
    );
  }
  const order = (id: string) => employeeOrder.indexOf(id);
  return [...rows.values()].sort((a, b) => (a.key === b.key ? order(a.employeeId) - order(b.employeeId) : b.key.localeCompare(a.key)));
}
