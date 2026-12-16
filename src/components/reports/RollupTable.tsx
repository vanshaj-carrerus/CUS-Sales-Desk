"use client";

import { Fragment, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Pencil, Trash2 } from "lucide-react";
import { Avatar, Button, DeletedBadge, EmptyState, STACK_LABEL, cn, stagger } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { useFloorLabel } from "@/hooks/useFloors";
import { useUrlParams, useUrlState } from "@/hooks/useUrlState";
import { COLUMNS, formatMetric } from "@/lib/reportConfig";
import type { RollupRow } from "@/lib/rollups";
import type { Employee, Granularity, MetricValues, ReportKind } from "@/types/sales";

interface RollupTableProps {
  kind: ReportKind;
  granularity: Granularity;
  rows: readonly RollupRow[];
  getEmployee: (id: string) => Employee | undefined;
  /** Admin view: one header row per day / week / month, employees listed beneath (like the team sheets). */
  grouped?: boolean;
  /** Shows an edit button on daily rows. */
  onEdit?: (reportId: string) => void;
  /** Shows a delete button on daily rows. */
  onDelete?: (reportId: string) => void;
  /** Footer totals row. */
  totals?: MetricValues;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  highlightKey?: string | null;
}

const ROW_OPTIONS = ["10", "30", "50", "100", "all"] as const;
const rowOptions = (pageSize: number) =>
  [...new Set([...ROW_OPTIONS.filter((o) => o !== "all"), String(pageSize)])]
    .sort((a, b) => Number(a) - Number(b))
    .concat("all")
    .map((v) => ({ value: v, label: v === "all" ? "All rows" : `${v} rows` }));

/** How many rows to show, kept in the URL (?rows=50 or ?rows=all) so it survives a refresh. */
function useRowsPerPage(pageSize: number): [string, (value: string) => void] {
  const [param, setParam] = useUrlState<string>("rows", String(pageSize));
  const size = rowOptions(pageSize).some((o) => o.value === param) ? param : String(pageSize);
  return [size, setParam];
}

/** The rows-per-page dropdown. Every copy on a page shares the one URL value, so they always agree. */
export function RowsPerPageSelect({ pageSize, label = "Rows per page" }: { pageSize: number; label?: string }) {
  const [size, setSize] = useRowsPerPage(pageSize);
  return <Select label={label} hideLabel className="w-32" value={size} onChange={(e) => setSize(e.target.value)} options={rowOptions(pageSize)} />;
}

const cell = (value: number, money?: boolean) => (money && value === 0 ? "–" : formatMetric(value, money));

export function RollupTable({
  kind,
  granularity,
  rows,
  getEmployee,
  grouped = false,
  onEdit,
  onDelete,
  totals,
  pageSize = 15,
  emptyTitle = "No reports yet",
  emptyDescription = "Nothing matches this view.",
  highlightKey,
}: RollupTableProps) {
  // How many rows to show lives in the URL (?rows=50 or ?rows=all) so it survives a refresh.
  const [size] = useRowsPerPage(pageSize);
  // "Show more" adds on top of the chosen size; picking another size starts over.
  const [extra, setExtra] = useState({ size, count: 0 });
  const more = extra.size === size ? extra.count : 0;
  const visible = size === "all" ? Number.POSITIVE_INFINITY : Number(size) + more;
  const floorLabel = useFloorLabel();
  const columns = COLUMNS[kind];
  const showEmployee = grouped;
  const showDays = granularity !== "daily";
  const firstKey = showEmployee ? "person" : "date";

  // Click a column heading to sort by it: first click one way, second click the other way, third click clears it.
  // The sort lives in the URL (?sort=calls&dir=desc). On the grouped admin view, rows are sorted within each day,
  // week or month; the days themselves stay newest first.
  const url = useUrlParams();
  const sortable = [firstKey, ...(showDays ? ["days"] : []), ...columns.map((c) => c.id)];
  const rawSort = url.get("sort");
  const sortKey = rawSort && sortable.includes(rawSort) ? rawSort : "";
  const sortDir: "asc" | "desc" = url.get("dir") === "asc" ? "asc" : "desc";
  const firstDir = (key: string) => (key === "person" || key === "date" ? "asc" : "desc");
  const toggleSort = (key: string) => {
    if (sortKey !== key) url.set({ sort: key, dir: firstDir(key) });
    else if (sortDir === firstDir(key)) url.set({ sort: key, dir: sortDir === "asc" ? "desc" : "asc" });
    else url.set({ sort: null, dir: null });
  };
  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const valueOf = (row: RollupRow): string | number =>
      sortKey === "person" ? (getEmployee(row.employeeId)?.name ?? row.employeeId).toLowerCase() : sortKey === "date" ? row.key : sortKey === "days" ? row.days : (row.totals[sortKey] ?? 0);
    const factor = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (grouped && a.key !== b.key) return b.key.localeCompare(a.key);
      const x = valueOf(a);
      const y = valueOf(b);
      return (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y)) * factor;
    });
  }, [rows, sortKey, sortDir, grouped, getEmployee]);
  const sortHeader = (key: string, label: string, align: "left" | "right", title?: string) => {
    const active = sortKey === key;
    const Icon = !active ? ChevronsUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        key={key}
        scope="col"
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
        className={cn("font-medium whitespace-nowrap", align === "right" ? "px-3 py-2.5 text-right" : "px-5 py-2.5")}
        title={title}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className={cn("inline-flex items-center gap-1 rounded transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent", active && "text-ink")}
        >
          {label}
          <Icon className={cn("size-3", !active && "opacity-40")} aria-hidden />
        </button>
      </th>
    );
  };
  const colSpan = columns.length + 1 + (showEmployee ? 0 : 1) + (showDays ? 1 : 0) + (onEdit || onDelete ? 1 : 0);

  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  const shown = sortedRows.slice(0, visible);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm max-md:block md:min-w-[720px]">
          <thead className="max-md:sr-only">
            <tr className="border-y border-line text-xs text-ink-faint">
              {sortHeader(firstKey, showEmployee ? "Sales person" : granularity === "daily" ? "Date" : granularity === "weekly" ? "Week" : "Month", "left")}
              {showDays ? sortHeader("days", "Days", "right") : null}
              {columns.map((c) => sortHeader(c.id, c.short, "right", c.label))}
              {onEdit || onDelete ? <th className={cn("px-3 py-2.5", onEdit && onDelete ? "w-24" : "w-16")} /> : null}
            </tr>
          </thead>
          <tbody className="max-md:block max-md:border-t max-md:border-line">
            {shown.map((row, i) => {
              const employee = getEmployee(row.employeeId);
              const startsGroup = grouped && (i === 0 || shown[i - 1].key !== row.key);
              return (
                <Fragment key={row.id}>
                  {startsGroup ? (
                    <tr className="border-t border-line bg-accent/8 max-md:block max-md:first:border-t-0">
                      <th colSpan={colSpan} scope="colgroup" className="px-5 py-2 text-left text-xs font-semibold tracking-wide text-ink max-md:block max-md:px-4">
                        {row.label}
                      </th>
                    </tr>
                  ) : null}
                  <tr
                    className={cn(
                      "relative border-t border-line transition hover:bg-hover max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-3 max-md:px-4 max-md:py-3.5",
                      row.key === highlightKey ? "row-flash" : "row-in",
                    )}
                    style={stagger(i)}
                  >
                    <td className="px-5 py-2.5 max-md:col-span-3 max-md:min-w-0 max-md:p-0 max-md:pr-10">
                      {showEmployee ? (
                        <div className="flex items-center gap-2.5">
                          {employee ? <Avatar rep={employee} size="sm" /> : null}
                          <span className="min-w-0">
                            <span className="block truncate text-ink">{employee?.name ?? row.employeeId}</span>
                            {floorLabel && employee && !employee.deleted ? <span className="block truncate text-xs text-ink-faint">{floorLabel(employee)}</span> : null}
                          </span>
                          {employee?.deleted ? <DeletedBadge /> : null}
                        </div>
                      ) : (
                        <span className="font-medium text-ink">{row.label}</span>
                      )}
                    </td>
                    {showDays ? (
                      <td data-label="Days" className={cn("px-3 py-2.5 text-right tabular-nums text-ink-muted max-md:p-0 max-md:text-left", STACK_LABEL)}>
                        {row.days}
                      </td>
                    ) : null}
                    {columns.map((c) => (
                      <td key={c.id} data-label={c.short} className={cn("px-3 py-2.5 text-right tabular-nums text-ink max-md:min-w-0 max-md:p-0 max-md:text-left", STACK_LABEL)}>
                        {cell(row.totals[c.id] ?? 0, c.money)}
                      </td>
                    ))}
                    {onEdit || onDelete ? (
                      <td className="px-3 py-2.5 text-right whitespace-nowrap max-md:absolute max-md:top-2 max-md:right-2 max-md:p-0">
                        {row.reportId && onEdit ? (
                          <button
                            type="button"
                            onClick={() => row.reportId && onEdit(row.reportId)}
                            aria-label={`Edit ${employee?.name ?? "employee"}'s report for ${row.label}`}
                            className="rounded-md p-1.5 text-ink-faint transition hover:bg-hover hover:text-ink max-md:p-2"
                          >
                            <Pencil className="size-4" />
                          </button>
                        ) : null}
                        {row.reportId && onDelete ? (
                          <button
                            type="button"
                            onClick={() => row.reportId && onDelete(row.reportId)}
                            aria-label={`Delete ${employee?.name ?? "employee"}'s report for ${row.label}`}
                            className="rounded-md p-1.5 text-ink-faint transition hover:bg-danger/10 hover:text-danger max-md:p-2"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          {totals ? (
            <tfoot className="max-md:block">
              <tr className="border-t-2 border-line-strong bg-hover font-semibold max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-3 max-md:px-4 max-md:py-3.5">
                <td className="px-5 py-3 text-ink max-md:col-span-3 max-md:p-0">Total ({rows.length} rows)</td>
                {showDays ? (
                  <td data-label="Days" className={cn("px-3 py-3 text-right tabular-nums text-ink-muted max-md:p-0 max-md:text-left", STACK_LABEL)}>
                    {rows.reduce((s, r) => s + r.days, 0)}
                  </td>
                ) : null}
                {columns.map((c) => (
                  <td key={c.id} data-label={c.short} className={cn("px-3 py-3 text-right tabular-nums text-ink max-md:min-w-0 max-md:p-0 max-md:text-left", STACK_LABEL)}>
                    {formatMetric(totals[c.id] ?? 0, c.money)}
                  </td>
                ))}
                {onEdit || onDelete ? <td className="max-md:hidden" /> : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-muted sm:px-5">
        <span>
          Showing {Math.min(visible, rows.length)} of {rows.length} rows
        </span>
        <div className="flex items-center gap-2">
          {visible < rows.length ? <Button onClick={() => setExtra({ size, count: more + Number(size) })}>Show more</Button> : null}
          <RowsPerPageSelect pageSize={pageSize} label="Rows per page (bottom)" />
        </div>
      </div>
    </>
  );
}
