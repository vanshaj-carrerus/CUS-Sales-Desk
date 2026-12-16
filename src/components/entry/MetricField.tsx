"use client";

import type { ReactNode } from "react";
import { Minus, Plus, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/primitives";

interface MetricFieldProps {
  id: string;
  label: string;
  icon: LucideIcon;
  value: number;
  onChange?: (value: number) => void;
  max?: number;
  prefix?: string;
  error?: string;
  /** Derived values are shown but not editable. */
  readOnly?: boolean;
  /** Small helper text under the field (shown when there's no error). */
  note?: ReactNode;
}

export function MetricField({ id, label, icon: Icon, value, onChange, max = 9999, prefix, error, readOnly, note }: MetricFieldProps) {
  const set = (next: number) => onChange?.(Math.max(0, Math.min(max, next)));

  return (
    <div>
      <div
        className={cn(
          "rounded-xl border bg-canvas/50 p-3 transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25",
          error ? "border-danger/60" : "border-line",
          readOnly && "bg-accent/5",
        )}
      >
        <label htmlFor={id} className="flex items-center gap-2 text-xs font-medium text-ink-muted">
          <Icon className="size-3.5 text-accent" />
          {label}
        </label>
        <div className="mt-2 flex items-center justify-between gap-1">
          {readOnly ? null : (
            <button
              type="button"
              aria-label={`Decrease ${label}`}
              tabIndex={-1}
              onClick={() => set(value - 1)}
              className="rounded-md p-1.5 text-ink-faint transition hover:bg-hover hover:text-ink active:scale-90"
            >
              <Minus className="size-4" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 items-baseline justify-center gap-0.5">
            {prefix ? <span className="text-lg text-ink-faint">{prefix}</span> : null}
            <input
              id={id}
              inputMode="numeric"
              value={value}
              readOnly={readOnly}
              onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")) || 0)}
              onFocus={(e) => e.target.select()}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className="w-full min-w-0 bg-transparent text-center text-2xl font-semibold tabular-nums text-ink outline-none"
            />
          </div>
          {readOnly ? null : (
            <button
              type="button"
              aria-label={`Increase ${label}`}
              tabIndex={-1}
              onClick={() => set(value + 1)}
              className="rounded-md p-1.5 text-ink-faint transition hover:bg-hover hover:text-ink active:scale-90"
            >
              <Plus className="size-4" />
            </button>
          )}
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : note ? (
        <p className="mt-1.5 text-xs text-ink-faint">{note}</p>
      ) : null}
    </div>
  );
}
