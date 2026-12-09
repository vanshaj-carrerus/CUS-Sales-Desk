import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import type { Employee } from "@/types/sales";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Sets the position of a block in a `stagger-in` / `row-in` sequence (0 appears first). */
export const stagger = (i: number): CSSProperties => ({ "--i": i }) as CSSProperties;

export function Card({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <section
      style={style}
      className={cn(
        "rounded-2xl border border-line bg-[var(--card-bg,var(--surface))] shadow-[var(--shadow)] [backdrop-filter:blur(var(--card-blur,0px))]",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-muted">{description}</p>
      </div>
      {actions}
    </header>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-accent-strong text-accent-ink hover:brightness-110 shadow-lg shadow-indigo-500/20 disabled:shadow-none",
  secondary: "border border-line-strong bg-transparent text-ink hover:bg-hover",
  ghost: "text-ink-muted hover:bg-hover hover:text-ink",
  danger: "text-danger hover:bg-danger/10",
};

export function Button({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition active:scale-[0.97]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

export const INPUT_CLASS =
  "w-full rounded-lg border border-line bg-canvas/60 px-3 py-2 text-sm text-ink placeholder:text-ink-faint " +
  "transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-50";

/**
 * A 32px square icon-only button with a 20px icon. Not built on `Button`: that one has horizontal padding for text,
 * which squeezes an icon to a few pixels once the width is fixed. `label` is the accessible name; `title` is the
 * (optional) shorter tooltip.
 */
export function IconButton({
  variant = "ghost",
  label,
  title,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg transition active:scale-90 [&_svg]:shrink-0",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "size-8 [&_svg]:size-5",
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

/** Compact monospace field for hex colours. */
export const HEX_INPUT_CLASS =
  "h-9 w-24 rounded-lg border border-line bg-canvas/60 px-2.5 font-mono text-xs text-ink uppercase " +
  "transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

export function Avatar({ rep, size = "md" }: { rep: Pick<Employee, "initials" | "color" | "name">; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "size-7 text-[11px]", md: "size-9 text-xs", lg: "size-11 text-sm" };
  return (
    <span
      aria-hidden
      title={rep.name}
      style={{ backgroundColor: rep.color }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-surface",
        sizes[size],
      )}
    >
      {rep.initials}
    </span>
  );
}

/** Small tag shown after the name of someone whose account has been deleted; hovering it explains. */
export function DeletedBadge() {
  return (
    <span
      title="Deleted user"
      className="inline-flex shrink-0 cursor-help items-center rounded-full border border-line-strong bg-hover px-1.5 py-0.5 text-[10px] leading-none font-medium text-ink-muted"
    >
      Deleted
    </span>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="fade-in px-6 py-12 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">{description}</p>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 rounded-md px-3 text-xs font-medium whitespace-nowrap transition",
            value === o.value ? "bg-accent/20 text-ink" : "text-ink-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
