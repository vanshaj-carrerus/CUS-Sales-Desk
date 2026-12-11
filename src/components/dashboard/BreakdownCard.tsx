"use client";

import { Card, CardHeader } from "@/components/ui/primitives";
import { useTheme } from "@/hooks/useTheme";
import { ratio, val } from "@/lib/analytics";
import { formatMetric } from "@/lib/reportConfig";
import type { MetricValues, ReportKind } from "@/types/sales";
import { chartColors, metricColor } from "./chartTheme";
import { BREAKDOWN } from "./dashboardConfig";

export function BreakdownCard({ kind, totals }: { kind: ReportKind; totals: MetricValues }) {
  const { theme } = useTheme();
  const colors = chartColors(theme);
  const config = BREAKDOWN[kind];
  const total = val(totals, config.totalId);

  return (
    <Card className="h-full">
      <CardHeader title={config.title} description={config.description} />
      <div className="px-5 pt-5 pb-5">
        <p className="text-3xl font-semibold tracking-tight text-ink tabular-nums">{formatMetric(total)}</p>
        <p className="text-xs text-ink-faint">{kind === "calling" ? "calls in the period" : "leads in the period"}</p>

        <div
          className="reveal-x mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full bg-hover"
          role="img"
          aria-label={config.parts.map((p) => `${p.name} ${ratio(val(totals, p.id), total).toFixed(0)}%`).join(", ")}
        >
          {config.parts.map((p) => {
            const share = ratio(val(totals, p.id), total);
            return share > 0 ? (
              <div key={p.id} style={{ width: `${share}%`, background: metricColor(colors, p.id) }} className="h-full first:rounded-l-full last:rounded-r-full" />
            ) : null;
          })}
        </div>

        <ul className="mt-5 space-y-3">
          {config.parts.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 text-ink-muted">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: metricColor(colors, p.id) }} />
                {p.name}
              </span>
              <span className="tabular-nums text-ink">
                {formatMetric(val(totals, p.id))}
                <span className="ml-2 text-xs text-ink-faint">{ratio(val(totals, p.id), total).toFixed(0)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
