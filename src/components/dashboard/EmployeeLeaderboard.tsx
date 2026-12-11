import { Avatar, Card, CardHeader, STACK_LABEL, cn, stagger } from "@/components/ui/primitives";
import type { EmployeeStats } from "@/lib/analytics";
import { COLUMNS, formatMetric } from "@/lib/reportConfig";
import { useFloorLabel } from "@/hooks/useFloors";
import type { ReportKind } from "@/types/sales";
import { LEADERBOARD_SORT } from "./dashboardConfig";

export function EmployeeLeaderboard({ kind, stats, selectedId }: { kind: ReportKind; stats: EmployeeStats[]; selectedId: string }) {
  const floorLabel = useFloorLabel();
  const sortKeys = LEADERBOARD_SORT[kind];
  const columns = COLUMNS[kind];
  const ranked = [...stats].sort((a, b) => {
    for (const k of sortKeys) {
      const diff = (b.values[k] ?? 0) - (a.values[k] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  });
  const sortLabel = sortKeys
    .map((k) => columns.find((c) => c.id === k)?.short.toLowerCase())
    .filter(Boolean)
    .join(", then ");

  return (
    <Card className="h-full overflow-hidden">
      <CardHeader title="Leaderboard" description={`Ranked by ${sortLabel}.`} />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm max-md:block md:min-w-[620px]">
          <thead className="max-md:sr-only">
            <tr className="border-y border-line text-xs text-ink-faint">
              <th className="px-5 py-2.5 font-medium">#</th>
              <th className="px-2 py-2.5 font-medium">Sales person</th>
              <th className="px-2 py-2.5 text-right font-medium">Days</th>
              {columns.map((c) => (
                <th key={c.id} className="px-2 py-2.5 text-right font-medium whitespace-nowrap last:pr-5" title={c.label}>
                  {c.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line max-md:block max-md:border-t max-md:border-line">
            {ranked.map((s, i) => (
              <tr key={s.employee.id} className={cn("row-in relative transition-opacity max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-3 max-md:px-4 max-md:py-3.5", selectedId !== "all" && selectedId !== s.employee.id && "opacity-40")} style={stagger(i)}>
                <td className="px-5 py-2.5 text-ink-faint tabular-nums max-md:absolute max-md:top-3.5 max-md:right-4 max-md:p-0 max-md:text-sm max-md:font-medium max-md:before:content-['#']">{i + 1}</td>
                <td className="px-2 py-2.5 max-md:col-span-3 max-md:min-w-0 max-md:p-0 max-md:pr-10">
                  <div className="flex items-center gap-2.5">
                    <Avatar rep={s.employee} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{s.employee.name}</span>
                      {floorLabel ? <span className="block truncate text-xs text-ink-faint">{floorLabel(s.employee)}</span> : null}
                    </span>
                  </div>
                </td>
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
