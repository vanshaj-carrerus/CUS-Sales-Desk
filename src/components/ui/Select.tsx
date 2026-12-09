import type { SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { INPUT_CLASS, cn } from "./primitives";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  hideLabel?: boolean;
}

export function Select({ label, options, hideLabel, className, ...props }: SelectProps) {
  return (
    <label className={cn("block", className)}>
      <span className={cn("mb-1.5 block text-xs font-medium text-ink-muted", hideLabel && "sr-only")}>{label}</span>
      <span className="relative block">
        <select {...props} className={cn(INPUT_CLASS, "h-9 appearance-none py-0 pr-9")}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-faint" />
      </span>
    </label>
  );
}
