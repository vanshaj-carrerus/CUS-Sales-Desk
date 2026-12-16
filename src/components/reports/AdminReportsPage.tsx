"use client";

import { useMemo, useState } from "react";
import { FilterX } from "lucide-react";
import { Button, Card, PageHeader, SegmentedControl, cn } from "@/components/ui/primitives";
import { DatePicker } from "@/components/ui/DatePicker";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { useFloorFilter, useFloorLabel } from "@/hooks/useFloors";
import { useReports } from "@/hooks/useReports";
import { useSession, useToday } from "@/hooks/useSession";
import { isIsoDate, matchesSearch, useUrlParams, useUrlText } from "@/hooks/useUrlState";
import { inRange, reportsOfKind } from "@/lib/analytics";
import { addDays } from "@/lib/dates";
import type { ExportTable } from "@/lib/exportTable";
import { COLUMNS, KIND_META, REPORT_KINDS } from "@/lib/reportConfig";
import { sumReports, toRows } from "@/lib/rollups";
import type { DateRange, Granularity, ReportKind } from "@/types/sales";
import { EditReportDrawer } from "./EditReportDrawer";
import { ExportReportButton } from "./ExportReportButton";
import { RollupTable, RowsPerPageSelect } from "./RollupTable";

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
  // The filters live in the URL (?type=…&period=…&from=…&to=…&employee=…&floor=…), so a refresh keeps them and the
  // link shows the same data to anyone with access. No from/to means the default range; "any" means no limit.
  const url = useUrlParams();
  const rawKind = url.get("type");
  const kind: ReportKind = REPORT_KINDS.find((k) => k === rawKind) ?? "calling";
  const rawPeriod = url.get("period");
  const granularity: Granularity = GRANULARITIES.find((g) => g.value === rawPeriod)?.value ?? "daily";
  const readDate = (key: string, fallback: string | null): string | null => {
    const raw = url.get(key);
    return raw === "any" ? null : isIsoDate(raw) ? raw : fallback;
  };
  const rangeFrom = readDate("from", presets[DEFAULT_PRESET].range.from);
  const rangeTo = readDate("to", presets[DEFAULT_PRESET].range.to);
  const range: DateRange = useMemo(() => ({ from: rangeFrom, to: rangeTo }), [rangeFrom, rangeTo]);
  const rawEmployee = url.get("employee") ?? "all";
  const employeeId = employees.some((e) => e.id === rawEmployee) ? rawEmployee : "all";
  const setKind = (k: ReportKind) => url.set({ type: k === "calling" ? null : k });
  const setGranularity = (g: Granularity) => url.set({ period: g === "daily" ? null : g });
  const setEmployeeId = (id: string) => url.set({ employee: id === "all" ? null : id });
  const setRange = (r: DateRange) => {
    const def = presets[DEFAULT_PRESET].range;
    const enc = (v: string | null, d: string | null) => (v === d ? null : (v ?? "any"));
    url.set({ from: enc(r.from, def.from), to: enc(r.to, def.to) });
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  // Search by name or email; kept in the URL (?q=…) like the other filters.
  const [search, setSearch] = useUrlText("q");
  const floorLabel = useFloorLabel();

  const filtered = useMemo(
    () =>
      inRange(reportsOfKind(reports, kind), range)
        .filter((r) => employeeId === "all" || r.employeeId === employeeId)
        .filter((r) => {
          const person = getEmployee(r.employeeId);
          return matchesSearch(search, person?.name ?? r.employeeName, person?.email);
        }),
    [reports, kind, range, employeeId, search, getEmployee],
  );
  const rows = useMemo(() => toRows(filtered, granularity, employees.map((e) => e.id)), [filtered, granularity, employees]);
  const totals = useMemo(() => sumReports(filtered), [filtered]);

  const activePreset = presets.find((p) => p.range.from === range.from && p.range.to === range.to);
  const isFiltered = search.trim() !== "" || employeeId !== "all" || floor.floorId !== "all" || range.from !== presets[DEFAULT_PRESET].range.from || range.to !== presets[DEFAULT_PRESET].range.to;

  // The table behind the Export button: every row matching the filters (not just the visible page), in the table's default order.
  const buildExport = (): ExportTable => {
    const columns = COLUMNS[kind];
    const daily = granularity === "daily";
    const periodKey = (key: string) => (granularity === "monthly" ? key.slice(0, 7) : key);
    const headers = [
      daily ? "Date" : granularity === "weekly" ? "Week starting" : "Month",
      "Sales person",
      "Email",
      ...(floorLabel ? ["Floors"] : []),
      ...(daily ? [] : ["Days"]),
      ...columns.map((c) => c.label),
    ];
    const lead = headers.length - columns.length;
    return {
      sheetName: `${KIND_META[kind].label} ${granularity}`,
      headers,
      rows: rows.map((row) => {
        const person = getEmployee(row.employeeId);
        return [
          periodKey(row.key),
          person?.name ?? row.employeeId,
          person?.email ?? "",
          ...(floorLabel ? [person && !person.deleted ? floorLabel(person) : ""] : []),
          ...(daily ? [] : [row.days]),
          ...columns.map((c) => row.totals[c.id] ?? 0),
        ];
      }),
      moneyColumns: columns.flatMap((c, i) => (c.money ? [lead + i] : [])),
      totals: [
        `Total (${rows.length} rows)`,
        ...Array<string>(lead - 1 - (daily ? 0 : 1)).fill(""),
        ...(daily ? [] : [rows.reduce((sum, r) => sum + r.days, 0)]),
        ...columns.map((c) => totals[c.id] ?? 0),
      ],
    };
  };
  const exportName = `${kind === "calling" ? "calling" : "lead-generation"}-reports-${granularity}-${range.from ?? "start"}-to-${range.to ?? "latest"}`;

  return (
    <>
      <PageHeader
        title={isAdmin ? "All Reports" : "Floor Reports"}
        description={
          isAdmin
            ? "Everyone's submissions on your floors. Switch between daily, weekly and monthly totals, and edit or delete daily entries."
            : "Your floors' submissions. Switch between daily, weekly and monthly totals."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportReportButton build={buildExport} filename={exportName} disabled={loadStatus === "loading" || rows.length === 0} />
            <SegmentedControl label="Report type" value={kind} options={KIND_OPTIONS} onChange={setKind} className="w-full sm:w-auto" />
          </div>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
        <SearchInput label="Search reports by name or email" placeholder="Search name or email…" value={search} onChange={setSearch} className="w-full sm:w-72" />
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
            <DatePicker label="From" value={range.from} max={range.to ?? undefined} clearable placeholder="Any date" onChange={(d) => setRange({ ...range, from: d })} />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">To</span>
            <DatePicker label="To" value={range.to} min={range.from ?? undefined} clearable placeholder="Any date" onChange={(d) => setRange({ ...range, to: d })} />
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
                setSearch("");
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
          <div className="flex flex-wrap items-center gap-2">
            <RowsPerPageSelect pageSize={30} label="Rows per page (top)" />
            <SegmentedControl label="Report period" value={granularity} options={GRANULARITIES} onChange={setGranularity} className="w-full sm:w-auto" />
          </div>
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
            emptyDescription="Try a wider date range, a different employee or a different search."
          />
        )}
      </Card>

      <EditReportDrawer reportId={editingId} onClose={() => setEditingId(null)} />
    </>
  );
}
