import { CURRENCY } from "@/lib/reportConfig";
import type { ChartColors } from "./chartTheme";

interface TooltipEntry {
  name?: string | number;
  value?: string | number | ReadonlyArray<string | number>;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<TooltipEntry>;
  colors: ChartColors;
  /** Prefix values with the currency symbol. */
  money?: boolean;
}

export function ChartTooltip({ active, label, payload, colors, money }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      className="min-w-40 rounded-lg border px-3 py-2.5 text-xs shadow-xl"
      style={{ background: colors.tooltipBg, borderColor: colors.tooltipBorder, color: colors.ink }}
    >
      <p className="mb-1.5 font-medium">{String(label ?? "")}</p>
      <ul className="space-y-1">
        {payload.map((entry) => (
          <li key={String(entry.name)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2" style={{ color: colors.inkMuted }}>
              <span className="size-2 rounded-full" style={{ background: entry.color }} />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums">
              {money ? CURRENCY : ""}
              {Number(entry.value).toLocaleString("en-US")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
