import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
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
  // Click a heading to sort the table by it (first click high to low, second low to high, third back to the ranking).
  // The # column always shows the real rank, so it still means something while the table is sorted another way.
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const rankOf = new Map(ranked.map((s, i) => [s.employee.id, i + 1]));
  const valueOf = (s: EmployeeStats, key: string): number | string => (key === "person" ? s.employee.name.toLowerCase() : key === "days" ? s.days : (s.values[key] ?? 0));
  const shown = sort
    ? [...ranked].sort((a, b) => {
        const x = valueOf(a, sort.key);
        const y = valueOf(b, sort.key);
        return (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y)) * (sort.dir === "asc" ? 1 : -1);
      })
    : ranked;
  const firstDir = (key: string) => (key === "person" ? "asc" : "desc");
  const toggleSort = (key: string) =>
    setSort((cur) => (!cur || cur.key !== key ? { key, dir: firstDir(key) } : cur.dir === firstDir(key) ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : null));
  const sortHeader = (key: string, label: string, className: string, title?: string) => {
    const active = sort?.key === key;
    const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th key={key} scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={className} title={title}>
        <button type="button" onClick={() => toggleSort(key)} className={cn("inline-flex items-center gap-1 rounded transition hover:text-ink focus-visible:outline-2 focus-visible:outline-accent", active && "text-ink")}>
          {label}
          <Icon className={cn("size-3", !active && "opacity-40")} aria-hidden />
        </button>
      </th>
    );
  };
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
              {sortHeader("person", "Sales person", "px-2 py-2.5 font-medium")}
              {sortHeader("days", "Days", "px-2 py-2.5 text-right font-medium")}
              {columns.map((c) => sortHeader(c.id, c.short, "px-2 py-2.5 text-right font-medium whitespace-nowrap last:pr-5", c.label))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line max-md:block max-md:border-t max-md:border-line">
            {shown.map((s, i) => (
              <tr key={s.employee.id} className={cn("row-in relative transition-opacity max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-3 max-md:px-4 max-md:py-3.5", selectedId !== "all" && selectedId !== s.employee.id && "opacity-40")} style={stagger(i)}>
                <td className="px-5 py-2.5 text-ink-faint tabular-nums max-md:absolute max-md:top-3.5 max-md:right-4 max-md:p-0 max-md:text-sm max-md:font-medium max-md:before:content-['#']">{rankOf.get(s.employee.id)}</td>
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
