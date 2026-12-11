"use client";

import { useMemo, useState } from "react";
import { FilterX } from "lucide-react";
import { Button, Card, PageHeader, SegmentedControl, cn } from "@/components/ui/primitives";
import { DatePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import { useFloorFilter } from "@/hooks/useFloors";
import { useReports } from "@/hooks/useReports";
import { useSession, useToday } from "@/hooks/useSession";
import { inRange, reportsOfKind } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import { KIND_META, REPORT_KINDS } from "@/lib/reportConfig";
import { sumReports, toRows } from "@/lib/rollups";
import type { DateRange, Granularity, ReportKind } from "@/types/sales";
import { EditReportDrawer } from "./EditReportDrawer";
import { RollupTable } from "./RollupTable";

const GRANULARITIES: ReadonlyArray<{ value: Granularity; label: string }> = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

const KIND_OPTIONS = REPORT_KINDS.map((k) => ({ value: k, label: KIND_META[k].label }));

const buildPresets = (today: string): Array<{ label: string; range: DateRange }> => [
  { label: "All time", range: { from: null, to: null } },
  { label: "Today", range: { from: today, to: today } },
  { label: "Last 7 days", range: { from: addDays(today, -6), to: today } },
  { label: "Last 30 days", range: { from: addDays(today, -29), to: today } },
];
const DEFAULT_PRESET = 2; // Last 7 days

export function AdminReportsPage() {
  const { reports: allReports, employees: allEmployees, getEmployee, loadStatus } = useReports();
  const { session } = useSession();
  const floor = useFloorFilter(allEmployees, allReports);
  const { reports, employees } = floor;
  // Only admins correct or delete reports; team leaders read them (and file their own from the report pages).
  const isAdmin = session?.role === "admin";
  const today = useToday();
  const presets = useMemo(() => buildPresets(today), [today]);
  const [kind, setKind] = useState<ReportKind>("calling");
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [range, setRange] = useState<DateRange>(() => presets[DEFAULT_PRESET].range);
  const [employeeId, setEmployeeId] = useState("all");
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      inRange(reportsOfKind(reports, kind), range).filter((r) => employeeId === "all" || r.employeeId === employeeId),
    [reports, kind, range, employeeId],
  );
  const rows = useMemo(() => toRows(filtered, granularity, employees.map((e) => e.id)), [filtered, granularity, employees]);
  const totals = useMemo(() => sumReports(filtered), [filtered]);

  const activePreset = presets.find((p) => p.range.from === range.from && p.range.to === range.to);
  const isFiltered = employeeId !== "all" || floor.floorId !== "all" || range.from !== presets[DEFAULT_PRESET].range.from || range.to !== presets[DEFAULT_PRESET].range.to;

  return (
    <>
      <PageHeader
        title={isAdmin ? "All Reports" : "Floor Reports"}
        description={
          isAdmin
            ? "Everyone's submissions on your floors. Switch between daily, weekly and monthly totals, and edit or delete daily entries."
            : "Your floors' submissions. Switch between daily, weekly and monthly totals."
        }
        actions={<SegmentedControl label="Report type" value={kind} options={KIND_OPTIONS} onChange={setKind} className="w-full sm:w-auto" />}
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date range presets">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setRange(p.range)}
              aria-pressed={activePreset?.label === p.label}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                activePreset?.label === p.label
                  ? "border-accent/50 bg-accent/15 text-ink"
                  : "border-line text-ink-muted hover:bg-hover hover:text-ink",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {floor.show ? (
            <Select
              label="Floor"
              value={floor.floorId}
              onChange={(e) => {
                floor.setFloorId(e.target.value);
                setEmployeeId("all");
              }}
              options={floor.options}
            />
          ) : null}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">From</span>
            <DatePicker label="From" value={range.from} max={range.to ?? undefined} clearable placeholder="Any date" onChange={(d) => setRange((r) => ({ ...r, from: d }))} />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">To</span>
            <DatePicker label="To" value={range.to} min={range.from ?? undefined} clearable placeholder="Any date" onChange={(d) => setRange((r) => ({ ...r, to: d }))} />
          </div>
          <Select
            label="Sales person"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            options={[{ value: "all", label: "All employees" }, ...employees.map((e) => ({ value: e.id, label: e.name }))]}
          />
          <div className="flex items-end">
            <Button
              className="w-full"
              disabled={!isFiltered}
              onClick={() => {
                setRange(presets[DEFAULT_PRESET].range);
                setEmployeeId("all");
                floor.setFloorId("all");
              }}
            >
              <FilterX className="size-4" /> Reset
            </Button>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-4 sm:px-5">
          <p className="text-sm text-ink-muted">
            <span className="font-semibold text-ink tabular-nums">{filtered.length}</span> daily reports in view
          </p>
          <SegmentedControl label="Report period" value={granularity} options={GRANULARITIES} onChange={setGranularity} className="w-full sm:w-auto" />
        </div>
        {granularity !== "daily" ? (
          <p className="border-t border-line bg-accent/5 px-4 py-2 text-xs text-ink-muted sm:px-5">
            Weekly (Mon–Sun) and monthly rows are totals of each employee&apos;s daily reports.
            {isAdmin ? " Switch to Daily to edit an entry." : ""}
          </p>
        ) : null}
        {loadStatus === "loading" ? (
          <div className="space-y-3 p-5" aria-busy>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-9 skeleton rounded-lg" />
            ))}
          </div>
        ) : (
          <RollupTable
            key={`${kind}:${granularity}:${floor.floorId}:${employeeId}:${range.from}:${range.to}`}
            kind={kind}
            granularity={granularity}
            rows={rows}
            getEmployee={getEmployee}
            grouped
            onEdit={isAdmin && granularity === "daily" ? setEditingId : undefined}
            totals={totals}
            pageSize={30}
            emptyTitle="No reports match these filters"
            emptyDescription="Try a wider date range or a different employee."
          />
        )}
      </Card>

      <EditReportDrawer reportId={editingId} onClose={() => setEditingId(null)} />
    </>
  );
}
