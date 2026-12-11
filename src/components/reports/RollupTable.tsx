"use client";

import { Fragment, useState } from "react";
import { Pencil } from "lucide-react";
import { Avatar, Button, DeletedBadge, EmptyState, STACK_LABEL, cn, stagger } from "@/components/ui/primitives";
import { useFloorLabel } from "@/hooks/useFloors";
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
  /** Only passed for admins; shows an edit button on daily rows. */
  onEdit?: (reportId: string) => void;
  /** Footer totals row. */
  totals?: MetricValues;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  highlightKey?: string | null;
}

const cell = (value: number, money?: boolean) => (money && value === 0 ? "–" : formatMetric(value, money));

export function RollupTable({
  kind,
  granularity,
  rows,
  getEmployee,
  grouped = false,
  onEdit,
  totals,
  pageSize = 15,
  emptyTitle = "No reports yet",
  emptyDescription = "Nothing matches this view.",
  highlightKey,
}: RollupTableProps) {
  const [visible, setVisible] = useState(pageSize);
  const floorLabel = useFloorLabel();
  const columns = COLUMNS[kind];
  const showEmployee = grouped;
  const showDays = granularity !== "daily";
  const colSpan = columns.length + 1 + (showEmployee ? 0 : 1) + (showDays ? 1 : 0) + (onEdit ? 1 : 0);

  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  const shown = rows.slice(0, visible);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm max-md:block md:min-w-[720px]">
          <thead className="max-md:sr-only">
            <tr className="border-y border-line text-xs text-ink-faint">
              <th className="px-5 py-2.5 font-medium">{showEmployee ? "Sales person" : granularity === "daily" ? "Date" : granularity === "weekly" ? "Week" : "Month"}</th>
              {showDays ? <th className="px-3 py-2.5 text-right font-medium">Days</th> : null}
              {columns.map((c) => (
                <th key={c.id} className="px-3 py-2.5 text-right font-medium whitespace-nowrap" title={c.label}>
                  {c.short}
                </th>
              ))}
              {onEdit ? <th className="w-16 px-3 py-2.5" /> : null}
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
                    {onEdit ? (
                      <td className="px-3 py-2.5 text-right max-md:absolute max-md:top-2 max-md:right-2 max-md:p-0">
                        {row.reportId ? (
                          <button
                            type="button"
                            onClick={() => row.reportId && onEdit(row.reportId)}
                            aria-label={`Edit ${employee?.name ?? "employee"}'s report for ${row.label}`}
                            className="rounded-md p-1.5 text-ink-faint transition hover:bg-hover hover:text-ink max-md:p-2"
                          >
                            <Pencil className="size-4" />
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
                {onEdit ? <td className="max-md:hidden" /> : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-muted sm:px-5">
        <span>
          Showing {Math.min(visible, rows.length)} of {rows.length} rows
        </span>
        {visible < rows.length ? <Button onClick={() => setVisible((v) => v + pageSize)}>Show more</Button> : null}
      </div>
    </>
  );
}
