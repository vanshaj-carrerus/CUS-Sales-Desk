import { Avatar, Card, CardHeader, cn, stagger } from "@/components/ui/primitives";
import type { EmployeeStats } from "@/lib/analytics";
import { COLUMNS, formatMetric } from "@/lib/reportConfig";
import type { ReportKind } from "@/types/sales";
import { LEADERBOARD_SORT } from "./dashboardConfig";

export function EmployeeLeaderboard({ kind, stats, selectedId }: { kind: ReportKind; stats: EmployeeStats[]; selectedId: string }) {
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
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead>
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
          <tbody className="divide-y divide-line">
            {ranked.map((s, i) => (
              <tr key={s.employee.id} className={cn("row-in transition-opacity", selectedId !== "all" && selectedId !== s.employee.id && "opacity-40")} style={stagger(i)}>
                <td className="px-5 py-2.5 text-ink-faint tabular-nums">{i + 1}</td>
                <td className="px-2 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar rep={s.employee} size="sm" />
                    <span className="text-ink">{s.employee.name}</span>
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums text-ink-muted">{s.days}</td>
                {columns.map((c) => (
                  <td key={c.id} className="px-2 py-2.5 text-right tabular-nums text-ink last:pr-5">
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
