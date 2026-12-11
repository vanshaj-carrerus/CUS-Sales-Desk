"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useTheme } from "@/hooks/useTheme";
import type { EmployeeStats } from "@/lib/analytics";
import type { ReportKind } from "@/types/sales";
import { ChartTooltip } from "./ChartTooltip";
import { chartColors, metricColor } from "./chartTheme";
import { COMPARISON } from "./dashboardConfig";

interface Props {
  kind: ReportKind;
  stats: EmployeeStats[];
  /** Employee currently filtered on, or "all". Others are dimmed. */
  selectedId: string;
}

export function EmployeeComparisonChart({ kind, stats, selectedId }: Props) {
  const { theme } = useTheme();
  const colors = chartColors(theme);
  const config = COMPARISON[kind];

  const data = useMemo(() => stats.map((s) => ({ id: s.employee.id, name: s.employee.name, ...s.values })), [stats]);
  const dim = (id: string) => (selectedId === "all" || selectedId === id ? 1 : 0.3);

  return (
    <Card className="h-full">
      <CardHeader title="Employee comparison" description={config.description} />
      {/* On a phone the names would run into each other, so each person gets a minimum width and the chart scrolls sideways. */}
      <div className="overflow-x-auto px-2 pt-4 pb-4 sm:px-5">
        <div className="h-72 sm:h-80" style={{ minWidth: data.length * 88 }} role="img" aria-label={`Bar chart: ${config.description}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -4 }} barGap={2}>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="name" tick={{ fill: colors.axis, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={{ fill: colors.axis, fontSize: 11 }} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
            <Tooltip cursor={{ fill: colors.grid }} content={<ChartTooltip colors={colors} />} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: colors.inkMuted, paddingTop: 8 }} />
            {config.series.map((s, i) => (
              <Bar
                key={s.id}
                dataKey={s.id}
                name={s.name}
                fill={metricColor(colors, s.id)}
                stackId={config.stacked ? "total" : undefined}
                radius={config.stacked ? (i === config.series.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0]}
                maxBarSize={22}
                animationDuration={650}
                animationEasing="ease-out"
                stroke={config.stacked ? colors.tooltipBg : undefined}
                strokeWidth={config.stacked ? 1 : 0}
              >
                {data.map((d) => (
                  <Cell key={d.id} fill={metricColor(colors, s.id)} fillOpacity={dim(d.id)} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
        </div>
      </div>
    </Card>
  );
}
