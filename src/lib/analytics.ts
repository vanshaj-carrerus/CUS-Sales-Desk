import { addDays, eachDay, formatShort, isWeekend } from "@/lib/dates";
import { sumReports } from "@/lib/rollups";
import type { DateRange, Employee, ISODate, MetricValues, Report, ReportKind } from "@/types/sales";

export interface Period {
  from: ISODate;
  to: ISODate;
}

export function reportsOfKind(reports: readonly Report[], kind: ReportKind): Report[] {
  return reports.filter((r) => r.kind === kind);
}

export function inRange(reports: readonly Report[], range: DateRange): Report[] {
  return reports.filter((r) => (!range.from || r.date >= range.from) && (!range.to || r.date <= range.to));
}

/** `days` calendar days ending at `end` (inclusive). */
export function periodEndingAt(end: ISODate, days: number): Period {
  return { from: addDays(end, -(days - 1)), to: end };
}

/** The equally long window immediately before `period`. */
export function previousPeriod(period: Period): Period {
  const days = eachDay(period.from, period.to).length;
  return { from: addDays(period.from, -days), to: addDays(period.from, -1) };
}

/** Percent change from `previous` to `current`; null when there is no baseline. */
export function percentDelta(current: number, previous: number): number | null {
  return previous === 0 ? null : ((current - previous) / previous) * 100;
}

export const ratio = (num: number, den: number): number => (den === 0 ? 0 : (num / den) * 100);

export const val = (v: MetricValues, id: string): number => v[id] ?? 0;

export interface DayPoint {
  date: ISODate;
  label: string;
  values: MetricValues;
}

/** One point per working day in the period (zero-filled), summed across the given reports. */
export function dailySeries(reports: readonly Report[], period: Period): DayPoint[] {
  const byDate = new Map<ISODate, Report[]>();
  for (const r of inRange(reports, period)) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
  return eachDay(period.from, period.to)
    .filter((d) => !isWeekend(d) || byDate.has(d))
    .map((date) => ({ date, label: formatShort(date), values: sumReports(byDate.get(date) ?? []) }));
}

/** Recharts wants flat rows: label plus one numeric field per metric id. */
export type ChartRow = Record<string, string | number>;

export const toChartRows = (points: readonly DayPoint[]): ChartRow[] =>
  points.map((p) => ({ date: p.date, label: p.label, ...p.values }));

export interface EmployeeStats {
  employee: Employee;
  days: number;
  values: MetricValues;
}

/** Per-employee totals; employees with no reports in the set are omitted. */
export function employeeBreakdown(reports: readonly Report[], employees: readonly Employee[]): EmployeeStats[] {
  return employees
    .map((employee) => {
      const mine = reports.filter((r) => r.employeeId === employee.id);
      return { employee, days: mine.length, values: sumReports(mine) };
    })
    .filter((s) => s.days > 0);
}

export function submittedOn(reports: readonly Report[], kind: ReportKind, date: ISODate): Set<string> {
  return new Set(reports.filter((r) => r.kind === kind && r.date === date).map((r) => r.employeeId));
}
