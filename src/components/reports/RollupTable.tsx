"use client";

import { Fragment, useState } from "react";
import { Pencil } from "lucide-react";
import { Avatar, Button, DeletedBadge, EmptyState, cn, stagger } from "@/components/ui/primitives";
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
  const columns = COLUMNS[kind];
  const showEmployee = grouped;
  const showDays = granularity !== "daily";
  const colSpan = columns.length + 1 + (showEmployee ? 0 : 1) + (showDays ? 1 : 0) + (onEdit ? 1 : 0);

  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  const shown = rows.slice(0, visible);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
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
          <tbody>
            {shown.map((row, i) => {
              const employee = getEmployee(row.employeeId);
              const startsGroup = grouped && (i === 0 || shown[i - 1].key !== row.key);
              return (
                <Fragment key={row.id}>
                  {startsGroup ? (
                    <tr className="border-t border-line bg-accent/8">
                      <th colSpan={colSpan} scope="colgroup" className="px-5 py-2 text-left text-xs font-semibold tracking-wide text-ink">
                        {row.label}
                      </th>
                    </tr>
                  ) : null}
                  <tr
                    className={cn(
                      "border-t border-line transition hover:bg-hover",
                      row.key === highlightKey ? "row-flash" : "row-in",
                    )}
                    style={stagger(i)}
                  >
                    <td className="px-5 py-2.5">
                      {showEmployee ? (
                        <div className="flex items-center gap-2.5">
                          {employee ? <Avatar rep={employee} size="sm" /> : null}
                          <span className="text-ink">{employee?.name ?? row.employeeId}</span>
                          {employee?.deleted ? <DeletedBadge /> : null}
                        </div>
                      ) : (
                        <span className="font-medium text-ink">{row.label}</span>
                      )}
                    </td>
                    {showDays ? <td className="px-3 py-2.5 text-right tabular-nums text-ink-muted">{row.days}</td> : null}
                    {columns.map((c) => (
                      <td key={c.id} className="px-3 py-2.5 text-right tabular-nums text-ink">
                        {cell(row.totals[c.id] ?? 0, c.money)}
                      </td>
                    ))}
                    {onEdit ? (
                      <td className="px-3 py-2.5 text-right">
                        {row.reportId ? (
                          <button
                            type="button"
                            onClick={() => row.reportId && onEdit(row.reportId)}
                            aria-label={`Edit ${employee?.name ?? "employee"}'s report for ${row.label}`}
                            className="rounded-md p-1.5 text-ink-faint transition hover:bg-hover hover:text-ink"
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
            <tfoot>
              <tr className="border-t-2 border-line-strong bg-hover font-semibold">
                <td className="px-5 py-3 text-ink">Total ({rows.length} rows)</td>
                {showDays ? <td className="px-3 py-3 text-right tabular-nums text-ink-muted">{rows.reduce((s, r) => s + r.days, 0)}</td> : null}
                {columns.map((c) => (
                  <td key={c.id} className="px-3 py-3 text-right tabular-nums text-ink">
                    {formatMetric(totals[c.id] ?? 0, c.money)}
                  </td>
                ))}
                {onEdit ? <td /> : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-ink-muted">
        <span>
          Showing {Math.min(visible, rows.length)} of {rows.length} rows
        </span>
        {visible < rows.length ? <Button onClick={() => setVisible((v) => v + pageSize)}>Show more</Button> : null}
      </div>
    </>
  );
}
