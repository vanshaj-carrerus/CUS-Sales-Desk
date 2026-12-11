"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader, SegmentedControl } from "@/components/ui/primitives";
import { useTheme } from "@/hooks/useTheme";
import { toChartRows, type DayPoint } from "@/lib/analytics";
import { CURRENCY, formatMetric } from "@/lib/reportConfig";
import type { ReportKind } from "@/types/sales";
import { ChartTooltip } from "./ChartTooltip";
import { chartColors, metricColor } from "./chartTheme";
import { TREND_MODES } from "./dashboardConfig";

export function TrendChart({ kind, points }: { kind: ReportKind; points: DayPoint[] }) {
  const { theme } = useTheme();
  const colors = chartColors(theme);
  const modes = TREND_MODES[kind];
  const [modeId, setModeId] = useState(modes[0].id);
  const [asTable, setAsTable] = useState(false);

  const mode = modes.find((m) => m.id === modeId) ?? modes[0];
  const data = useMemo(() => toChartRows(points), [points]);

  return (
    <Card className="h-full">
      <CardHeader
        title="Daily trend"
        description="Team totals per working day."
        action={
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <SegmentedControl
              label="Metric group"
              value={mode.id}
              options={modes.map((m) => ({ value: m.id, label: m.label }))}
              onChange={setModeId}
              className="min-w-0 flex-1 sm:flex-none"
            />
            <button
              type="button"
              aria-pressed={asTable}
              onClick={() => setAsTable((v) => !v)}
              className="h-9 shrink-0 rounded-lg border border-line px-3 text-xs font-medium text-ink-muted transition hover:bg-hover hover:text-ink"
            >
              {asTable ? "Chart" : "Table"}
            </button>
          </div>
        }
      />
      <div className="px-2 pt-4 pb-4 sm:px-5">
        {points.length === 0 ? (
          <p className="py-16 text-center text-sm text-ink-muted">No reports in this range.</p>
        ) : asTable ? (
          <div className="mx-1 max-h-96 overflow-auto rounded-lg border border-line sm:mx-0">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-surface text-ink-faint">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  {mode.series.map((s) => (
                    <th key={s.id} className="px-3 py-2 text-right font-medium">
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {points.map((p) => (
                  <tr key={p.date}>
                    <td className="px-3 py-1.5 text-ink">{p.label}</td>
                    {mode.series.map((s) => (
                      <td key={s.id} className="px-3 py-1.5 text-right tabular-nums text-ink-muted">
                        {formatMetric(p.values[s.id] ?? 0, mode.money)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-72 sm:h-96" role="img" aria-label={`Area chart of ${mode.series.map((s) => s.name).join(", ")} per day`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
                <defs>
                  {mode.series.map((s) => (
                    <linearGradient key={s.id} id={`fill-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={metricColor(colors, s.id)} stopOpacity={0.26} />
                      <stop offset="100%" stopColor={metricColor(colors, s.id)} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid stroke={colors.grid} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: colors.axis, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis
                  tick={{ fill: colors.axis, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={mode.money ? 56 : 44}
                  allowDecimals={false}
                  tickFormatter={(v: number) => (mode.money ? `${CURRENCY}${v}` : String(v))}
                />
                <Tooltip cursor={{ stroke: colors.cursor, strokeDasharray: "3 3" }} content={<ChartTooltip colors={colors} money={mode.money} />} />
                {mode.series.length > 1 ? (
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: colors.inkMuted, paddingTop: 8 }} />
                ) : null}
                {mode.series.map((s) => (
                  <Area
                    key={s.id}
                    type="monotone"
                    dataKey={s.id}
                    name={s.name}
                    stroke={metricColor(colors, s.id)}
                    strokeWidth={2}
                    fill={`url(#fill-${s.id})`}
                    dot={false}
                    activeDot={{ r: 4, stroke: colors.tooltipBg, strokeWidth: 2 }}
                    animationDuration={650}
                    animationEasing="ease-out"
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
  );
}
