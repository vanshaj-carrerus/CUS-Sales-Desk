import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, cn, stagger } from "@/components/ui/primitives";
import { CountUp } from "@/components/ui/CountUp";
import { Sparkline } from "./Sparkline";

export interface KpiCardProps {
  label: string;
  icon: LucideIcon;
  value: string;
  /** Secondary line, e.g. "412 connected". */
  detail: string;
  /** Change versus the previous period; null when there is no baseline. */
  delta: number | null;
  deltaUnit: "%" | "pts";
  deltaLabel: string;
  spark?: number[];
  sparkColor: string;
  /** Position in the dashboard's staggered entrance. */
  index?: number;
}

export function KpiCard({ label, icon: Icon, value, detail, delta, deltaUnit, deltaLabel, spark, sparkColor, index = 0 }: KpiCardProps) {
  const direction = delta === null || Math.abs(delta) < 0.05 ? "flat" : delta > 0 ? "up" : "down";
  const Arrow = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : Minus;
  const deltaText =
    delta === null
      ? "n/a"
      : `${delta > 0 ? "+" : ""}${delta.toFixed(Number.isInteger(delta) ? 0 : 1)}${deltaUnit === "%" ? "%" : " pts"}`;

  return (
    <Card className="stagger-in p-5 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-lg hover:shadow-black/10" style={stagger(index)}>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm text-ink-muted">{label}</p>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <p className="min-w-0 text-3xl font-semibold tracking-tight text-ink tabular-nums">
          <CountUp value={value} />
        </p>
        {spark ? <Sparkline values={spark} color={sparkColor} /> : null}
      </div>
      <p className="mt-1 text-xs text-ink-faint">{detail}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-3 text-xs">
        <span
          className={cn(
            "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium whitespace-nowrap tabular-nums",
            direction === "up" && "bg-emerald-500/15 text-positive",
            direction === "down" && "bg-rose-500/15 text-danger",
            direction === "flat" && "bg-hover text-ink-muted",
          )}
        >
          <Arrow className="size-3.5" />
          {deltaText}
        </span>
        <span className="whitespace-nowrap text-ink-faint">{deltaLabel}</span>
      </div>
    </Card>
  );
}
