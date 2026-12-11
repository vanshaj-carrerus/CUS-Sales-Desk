import { Building2 } from "lucide-react";
import { Card, CardHeader, STACK_LABEL, cn, stagger } from "@/components/ui/primitives";
import { COLUMNS, formatMetric } from "@/lib/reportConfig";
import type { MetricValues, ReportKind } from "@/types/sales";

export interface FloorStat {
  id: string;
  name: string;
  /** People on the floor who filed at least one report in the period. */
  reporters: number;
  days: number;
  values: MetricValues;
}

interface Props {
  kind: ReportKind;
  stats: FloorStat[];
  /** The floor currently filtered on, or "all". */
  selectedId: string;
  onSelect: (floorId: string) => void;
}

/** One row per floor for the same period as the rest of the dashboard. Click a floor to look at just that one. */
export function FloorBreakdown({ kind, stats, selectedId, onSelect }: Props) {
  const columns = COLUMNS[kind];
  return (
    <Card className="h-full overflow-hidden">
      <CardHeader title="By floor" description="Totals per floor. Someone on more than one floor counts towards each. Click a floor to look at just that one." />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm max-md:block md:min-w-[620px]">
          <thead className="max-md:sr-only">
            <tr className="border-y border-line text-xs text-ink-faint">
              <th className="px-5 py-2.5 font-medium">Floor</th>
              <th className="px-2 py-2.5 text-right font-medium">People</th>
              <th className="px-2 py-2.5 text-right font-medium">Days</th>
              {columns.map((c) => (
                <th key={c.id} className="px-2 py-2.5 text-right font-medium whitespace-nowrap last:pr-5" title={c.label}>
                  {c.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line max-md:block max-md:border-t max-md:border-line">
            {stats.map((s, i) => (
              <tr
                key={s.id}
                className={cn("row-in relative max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-3 max-md:px-4 max-md:py-3.5", selectedId !== "all" && selectedId !== s.id && "opacity-40")}
                style={stagger(i)}
              >
                <td className="px-5 py-2.5 max-md:col-span-3 max-md:p-0">
                  <button
                    type="button"
                    onClick={() => onSelect(selectedId === s.id ? "all" : s.id)}
                    aria-pressed={selectedId === s.id}
                    className="flex min-w-0 items-center gap-2.5 text-left text-ink hover:text-accent"
                  >
                    <Building2 className="size-4 shrink-0 text-ink-faint" />
                    <span className="truncate font-medium">{s.name}</span>
                  </button>
                </td>
                <td data-label="People" className={cn("px-2 py-2.5 text-right tabular-nums text-ink-muted max-md:p-0 max-md:text-left", STACK_LABEL)}>{s.reporters}</td>
                <td data-label="Days" className={cn("px-2 py-2.5 text-right tabular-nums text-ink-muted max-md:p-0 max-md:text-left", STACK_LABEL)}>{s.days}</td>
                {columns.map((c) => (
                  <td key={c.id} data-label={c.short} className={cn("px-2 py-2.5 text-right tabular-nums text-ink last:pr-5 max-md:min-w-0 max-md:p-0 max-md:text-left max-md:last:pr-0", STACK_LABEL)}>
                    {c.money && !s.values[c.id] ? "–" : formatMetric(s.values[c.id] ?? 0, c.money)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
