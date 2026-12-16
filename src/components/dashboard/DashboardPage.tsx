"use client";

import { useMemo } from "react";
import { PageHeader, SegmentedControl, stagger } from "@/components/ui/primitives";
import { DatePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import { useFloorFilter, useFloors } from "@/hooks/useFloors";
import { useReports } from "@/hooks/useReports";
import { useToday } from "@/hooks/useSession";
import { useTheme } from "@/hooks/useTheme";
import { isIsoDate, useUrlParams } from "@/hooks/useUrlState";
import {
  dailySeries,
  employeeBreakdown,
  inRange,
  percentDelta,
  periodEndingAt,
  previousPeriod,
  reportsOfKind,
  submittedOn,
  val,
} from "@/lib/analytics";
import { addDays, diffDays, formatMedium, formatShort } from "@/lib/dates";
import { KIND_META, REPORT_KINDS } from "@/lib/reportConfig";
import { sumReports } from "@/lib/rollups";
import type { ReportKind } from "@/types/sales";
import { BreakdownCard } from "./BreakdownCard";
import { EmployeeComparisonChart } from "./EmployeeComparisonChart";
import { EmployeeLeaderboard } from "./EmployeeLeaderboard";
import { FloorBreakdown } from "./FloorBreakdown";
import { KpiCard } from "./KpiCard";
import { SubmissionTracker } from "./SubmissionTracker";
import { TrendChart } from "./TrendChart";
import { chartColors, metricColor } from "./chartTheme";
import { KPI_SPECS } from "./dashboardConfig";

const KIND_OPTIONS = REPORT_KINDS.map((k) => ({ value: k, label: KIND_META[k].label }));
const RANGE_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
  { value: "custom", label: "Custom" },
];
const DEFAULT_DAYS = "14";

export function DashboardPage() {
  const { reports: allReports, employees: allEmployees, loadStatus } = useReports();
  const floor = useFloorFilter(allEmployees, allReports);
  const { reports, employees } = floor;
  const { floors } = useFloors();
  const today = useToday();
  const { theme } = useTheme();
  const colors = chartColors(theme);
  // The filters live in the URL (?type=…&range=…&from=…&to=…&employee=…&floor=…), so a refresh keeps them and
  // the link shows the same data to anyone with access.
  const url = useUrlParams();
  const rawKind = url.get("type");
  const kind: ReportKind = REPORT_KINDS.find((k) => k === rawKind) ?? "calling";
  const rawRange = url.get("range");
  const days = RANGE_OPTIONS.some((o) => o.value === rawRange) ? (rawRange as string) : DEFAULT_DAYS;
  const isCustom = days === "custom";
  const rawFrom = url.get("from");
  const rawTo = url.get("to");
  const customA = isIsoDate(rawFrom) ? rawFrom : addDays(today, -(Number(DEFAULT_DAYS) - 1));
  const customB = isIsoDate(rawTo) ? rawTo : today;
  const customFrom = customA <= customB ? customA : customB;
  const customTo = customA <= customB ? customB : customA;
  const rawEmployee = url.get("employee") ?? "all";

  const setKind = (k: ReportKind) => url.set({ type: k === "calling" ? null : k, employee: null });
  const setDays = (v: string) => url.set({ range: v === DEFAULT_DAYS ? null : v, from: null, to: null });
  const setCustomRange = (from: string, to: string) => url.set({ range: "custom", from, to });
  const setEmployeeId = (id: string) => url.set({ employee: id === "all" ? null : id });

  // Anyone can file either report, so the picker lists whoever has filed this kind or usually files it.
  const kindEmployees = useMemo(() => {
    const filed = new Set(reports.filter((r) => r.kind === kind).map((r) => r.employeeId));
    return employees.filter((e) => e.focus === kind || filed.has(e.id));
  }, [employees, reports, kind]);
  // Only people who usually file this kind are chased for today's report.
  const expectedToday = useMemo(() => employees.filter((e) => e.focus === kind), [employees, kind]);

  const employeeId = kindEmployees.some((e) => e.id === rawEmployee) ? rawEmployee : "all";

  const view = useMemo(() => {
    const period = isCustom ? { from: customFrom, to: customTo } : periodEndingAt(today, Number(days));
    const prev = previousPeriod(period);
    const ofKind = reportsOfKind(reports, kind);
    const scoped = employeeId === "all" ? ofKind : ofKind.filter((r) => r.employeeId === employeeId);
    const current = inRange(scoped, period);
    const previous = inRange(scoped, prev);
    return {
      period,
      cur: sumReports(current),
      pre: sumReports(previous),
      series: dailySeries(scoped, period),
      // The comparison table and chart always show everyone in the period, regardless of the filter.
      stats: employeeBreakdown(inRange(ofKind, period), employees),
      // One row per floor (people on several floors count towards each), for the "By floor" card.
      floorStats: floors.map((f) => {
        const ids = new Set(employees.filter((e) => e.floorIds.includes(f.id)).map((e) => e.id));
        const mine = inRange(ofKind, period).filter((r) => ids.has(r.employeeId));
        return { id: f.id, name: f.name, reporters: new Set(mine.map((r) => r.employeeId)).size, days: mine.length, values: sumReports(mine) };
      }),
      submittedToday: submittedOn(reports, kind, today),
    };
  }, [reports, employees, floors, kind, days, isCustom, customFrom, customTo, employeeId, today]);

  const vsLabel = `vs prev. ${diffDays(view.period.from, view.period.to) + 1}d`;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatShort(view.period.from)} – ${formatMedium(view.period.to)}`}
        actions={
          <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end">
            <SegmentedControl
              label="Report type"
              value={kind}
              options={KIND_OPTIONS}
              onChange={setKind}
            />
            <SegmentedControl label="Date range" value={days} options={RANGE_OPTIONS} onChange={setDays} />
            {isCustom ? (
              <>
                <DatePicker label="From" value={customFrom} max={customTo} onChange={(d) => d && setCustomRange(d, customTo)} className="sm:w-40" />
                <DatePicker label="To" value={customTo} min={customFrom} max={today} onChange={(d) => d && setCustomRange(customFrom, d)} className="sm:w-40" />
              </>
            ) : null}
            {floor.show ? (
              <div data-tour="floor-filter" className="sm:w-44">
                <Select
                  label="Floor"
                  hideLabel
                  value={floor.floorId}
                  onChange={(e) => {
                    floor.setFloorId(e.target.value);
                    setEmployeeId("all");
                  }}
                  options={floor.options}
                />
              </div>
            ) : null}
            <Select
              label="Sales person"
              hideLabel
              className="sm:w-44"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              options={[{ value: "all", label: "All employees" }, ...kindEmployees.map((e) => ({ value: e.id, label: e.name }))]}
            />
          </div>
        }
      />

      {loadStatus === "loading" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-40 skeleton rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {KPI_SPECS[kind].map((spec, i) => {
              const cur = spec.metric(view.cur);
              const pre = spec.metric(view.pre);
              const hasBaseline = val(view.pre, "reports") > 0;
              const delta = !hasBaseline ? null : spec.delta === "points" ? cur - pre : percentDelta(cur, pre);
              return (
                <KpiCard
                  key={spec.label}
                  index={i}
                  label={spec.label}
                  icon={spec.icon}
                  value={spec.format(view.cur)}
                  detail={spec.detail(view.cur)}
                  delta={delta}
                  deltaUnit={spec.delta === "points" ? "pts" : "%"}
                  deltaLabel={vsLabel}
                  spark={view.series.map((p) => spec.metric(p.values))}
                  sparkColor={metricColor(colors, spec.colorId)}
                />
              );
            })}
          </div>

          <div className="stagger-in grid grid-cols-1 gap-4 xl:grid-cols-3" style={stagger(KPI_SPECS[kind].length)}>
            <div className="min-w-0 xl:col-span-2">
              <TrendChart key={kind} kind={kind} points={view.series} />
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-4">
              <BreakdownCard kind={kind} totals={view.cur} />
              <SubmissionTracker
                date={today}
                expected={expectedToday}
                submittedIds={view.submittedToday}
                kindLabel={KIND_META[kind].label}
              />
            </div>
          </div>

          {floor.show && floor.floorId === "all" ? (
            <div className="stagger-in min-w-0" style={stagger(KPI_SPECS[kind].length + 1)}>
              <FloorBreakdown kind={kind} stats={view.floorStats} selectedId={floor.floorId} onSelect={(id) => { floor.setFloorId(id); setEmployeeId("all"); }} />
            </div>
          ) : null}

          <div className="stagger-in min-w-0" style={stagger(KPI_SPECS[kind].length + 1)}>
            <EmployeeComparisonChart kind={kind} stats={view.stats} selectedId={employeeId} />
          </div>

          <div className="stagger-in min-w-0" style={stagger(KPI_SPECS[kind].length + 2)}>
            <EmployeeLeaderboard kind={kind} stats={view.stats} selectedId={employeeId} />
          </div>
        </div>
      )}
    </>
  );
}
