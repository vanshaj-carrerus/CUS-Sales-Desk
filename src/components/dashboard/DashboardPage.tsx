"use client";

import { useMemo, useState } from "react";
import { PageHeader, SegmentedControl, stagger } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { useReports } from "@/hooks/useReports";
import { useToday } from "@/hooks/useSession";
import { useTheme } from "@/hooks/useTheme";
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
import { formatMedium, formatShort } from "@/lib/dates";
import { KIND_META, REPORT_KINDS } from "@/lib/reportConfig";
import { sumReports } from "@/lib/rollups";
import type { ReportKind } from "@/types/sales";
import { BreakdownCard } from "./BreakdownCard";
import { EmployeeComparisonChart } from "./EmployeeComparisonChart";
import { EmployeeLeaderboard } from "./EmployeeLeaderboard";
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
];

export function DashboardPage() {
  const { reports, employees, loadStatus } = useReports();
  const today = useToday();
  const { theme } = useTheme();
  const colors = chartColors(theme);
  const [kind, setKind] = useState<ReportKind>("calling");
  const [days, setDays] = useState("14");
  const [employeeId, setEmployeeId] = useState("all");

  // Anyone can file either report, so the picker lists whoever has filed this kind or usually files it.
  const kindEmployees = useMemo(() => {
    const filed = new Set(reports.filter((r) => r.kind === kind).map((r) => r.employeeId));
    return employees.filter((e) => e.focus === kind || filed.has(e.id));
  }, [employees, reports, kind]);
  // Only people who usually file this kind are chased for today's report.
  const expectedToday = useMemo(() => employees.filter((e) => e.focus === kind), [employees, kind]);

  const view = useMemo(() => {
    const n = Number(days);
    const period = periodEndingAt(today, n);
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
      submittedToday: submittedOn(reports, kind, today),
    };
  }, [reports, employees, kind, days, employeeId, today]);

  const vsLabel = `vs prev. ${days}d`;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatShort(view.period.from)} – ${formatMedium(view.period.to)} · ${KIND_META[kind].label.toLowerCase()} performance`}
        actions={
          <div className="flex flex-wrap items-end gap-3">
            <SegmentedControl
              label="Report type"
              value={kind}
              options={KIND_OPTIONS}
              onChange={(k) => {
                setKind(k);
                setEmployeeId("all");
              }}
            />
            <SegmentedControl label="Date range" value={days} options={RANGE_OPTIONS} onChange={setDays} />
            <Select
              label="Sales person"
              hideLabel
              className="w-44"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              options={[{ value: "all", label: "All employees" }, ...kindEmployees.map((e) => ({ value: e.id, label: e.name }))]}
            />
          </div>
        }
      />

      {loadStatus === "loading" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-40 skeleton rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

          <div className="stagger-in grid gap-4 xl:grid-cols-3" style={stagger(KPI_SPECS[kind].length)}>
            <div className="xl:col-span-2">
              <TrendChart key={kind} kind={kind} points={view.series} />
            </div>
            <div className="grid gap-4">
              <BreakdownCard kind={kind} totals={view.cur} />
              <SubmissionTracker
                date={today}
                expected={expectedToday}
                submittedIds={view.submittedToday}
                kindLabel={KIND_META[kind].label}
              />
            </div>
          </div>

          <div className="stagger-in" style={stagger(KPI_SPECS[kind].length + 1)}>
            <EmployeeComparisonChart kind={kind} stats={view.stats} selectedId={employeeId} />
          </div>

          <div className="stagger-in" style={stagger(KPI_SPECS[kind].length + 2)}>
            <EmployeeLeaderboard kind={kind} stats={view.stats} selectedId={employeeId} />
          </div>
        </div>
      )}
    </>
  );
}
