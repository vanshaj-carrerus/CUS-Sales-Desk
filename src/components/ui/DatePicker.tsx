"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { INPUT_CLASS, cn } from "@/components/ui/primitives";
import { useToday } from "@/hooks/useSession";
import { addDays, formatLong, formatMedium, formatMonth, startOfMonth, startOfWeek } from "@/lib/dates";
import type { ISODate } from "@/types/sales";

/** Monday-first, matching the Mon–Sun weeks used in the weekly roll-ups. */
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH_SHORT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (d: ISODate) => {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
};

/** The same day-of-month in another month (or the month's last day if it's shorter). */
export function inMonth(d: ISODate, year: number, month: number): ISODate {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth() + 1;
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${pad(m)}-${pad(Math.min(parts(d).day, length))}`;
}

export function shiftMonths(d: ISODate, n: number): ISODate {
  const { y, m } = parts(d);
  return inMonth(d, y, m + n);
}

const inRange = (d: ISODate, min?: ISODate, max?: ISODate) => (!min || d >= min) && (!max || d <= max);
const clampDate = (d: ISODate, min?: ISODate, max?: ISODate) => (min && d < min ? min : max && d > max ? max : d);

const POPOVER_GAP = 6;
const EDGE = 8;

interface DatePickerProps {
  value: ISODate | null;
  onChange: (value: ISODate | null) => void;
  /** Accessible name, e.g. "Report date". */
  label: string;
  min?: ISODate;
  max?: ISODate;
  /** Shows a Clear button for optional dates. */
  clearable?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * A themed date picker: a button showing the date, and a calendar that opens beneath it. Pick a day, jump to
 * another month or year from the title, or use the keyboard (arrows move by day and week, PageUp/PageDown by month,
 * Home/End to the start and end of the week, Esc closes). Dates outside `min`..`max` can't be chosen.
 * Values are `YYYY-MM-DD` strings, exactly like the native date input it replaces.
 */
export function DatePicker({ value, onChange, label, min, max, clearable = false, placeholder = "Select date", className }: DatePickerProps) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"days" | "months">("days");
  /** The day the keyboard is on; its month is the month on show. */
  const [cursor, setCursor] = useState<ISODate>(value ?? today);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  /** Set by keyboard navigation and on open, so focus follows the cursor, but not when you click the arrows. */
  const focusGrid = useRef(false);

  const openPicker = () => {
    setCursor(clampDate(value ?? today, min, max));
    setView("days");
    focusGrid.current = true;
    setOpen(true);
  };

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const choose = (d: ISODate) => {
    onChange(d);
    close();
  };

  // Keep the calendar attached to the button while the page scrolls or resizes.
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    const place = () => {
      const trigger = triggerRef.current;
      const pop = popRef.current;
      if (trigger && pop) {
        const r = trigger.getBoundingClientRect();
        const w = pop.offsetWidth;
        const h = pop.offsetHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const below = r.bottom + POPOVER_GAP;
        const above = r.top - POPOVER_GAP - h;
        const top = below + h + EDGE <= vh || above < EDGE ? below : above;
        pop.style.top = `${Math.max(EDGE, Math.min(top, vh - h - EDGE))}px`;
        pop.style.left = `${Math.max(EDGE, Math.min(r.left, vw - w - EDGE))}px`;
        pop.style.visibility = "visible";
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!popRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, close]);

  // Move focus onto the cursor day after keyboard navigation (or when the calendar opens).
  useEffect(() => {
    if (!open || !focusGrid.current) return;
    focusGrid.current = false;
    popRef.current?.querySelector<HTMLElement>(`[data-date="${cursor}"]`)?.focus();
  });

  const move = (d: ISODate) => {
    focusGrid.current = true;
    setCursor(clampDate(d, min, max));
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const next: Record<string, ISODate> = {
      ArrowLeft: addDays(cursor, -1),
      ArrowRight: addDays(cursor, 1),
      ArrowUp: addDays(cursor, -7),
      ArrowDown: addDays(cursor, 7),
      Home: startOfWeek(cursor),
      End: addDays(startOfWeek(cursor), 6),
      PageUp: shiftMonths(cursor, e.shiftKey ? -12 : -1),
      PageDown: shiftMonths(cursor, e.shiftKey ? 12 : 1),
    };
    if (e.key in next) {
      e.preventDefault();
      move(next[e.key]);
    }
  };

  const { y: cursorYear, m: cursorMonth } = parts(cursor);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(startOfWeek(startOfMonth(cursor)), i));
  const monthKey = cursor.slice(0, 7);

  const navButton = "inline-flex size-8 items-center justify-center rounded-lg text-ink-muted transition hover:bg-hover hover:text-ink active:scale-90";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${value ? formatLong(value) : "no date selected"}`}
        onClick={() => (open ? close() : openPicker())}
        className={cn(
          INPUT_CLASS,
          "flex h-9 items-center justify-between gap-2 py-0 text-left aria-expanded:border-accent aria-expanded:ring-2 aria-expanded:ring-accent/25",
          className,
        )}
      >
        <span className={cn("truncate", !value && "text-ink-faint")}>{value ? formatMedium(value) : placeholder}</span>
        <CalendarDays className="size-4 shrink-0 text-ink-faint" aria-hidden />
      </button>

      {open
        ? createPortal(
            <div
              ref={popRef}
              role="dialog"
              aria-label={`Choose ${label.toLowerCase()}`}
              className="rise-in fixed z-[80] w-[18.5rem] max-w-[calc(100vw-1rem)] rounded-2xl border border-line-strong bg-elevated p-3 text-ink shadow-2xl"
              style={{ visibility: "hidden", top: 0, left: 0 }}
            >
              <div className="mb-2 flex items-center justify-between gap-1">
                <button
                  type="button"
                  className={navButton}
                  aria-label={view === "days" ? "Previous month" : "Previous year"}
                  onClick={() => setCursor((c) => (view === "days" ? shiftMonths(c, -1) : shiftMonths(c, -12)))}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setView((v) => (v === "days" ? "months" : "days"))}
                  aria-label={view === "days" ? "Choose month and year" : "Back to days"}
                  className="group inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold tracking-tight transition hover:bg-hover"
                >
                  {view === "days" ? formatMonth(cursor) : cursorYear}
                  <ChevronDown className={cn("size-3.5 text-ink-faint transition-transform", view === "months" && "rotate-180")} aria-hidden />
                </button>
                <button
                  type="button"
                  className={navButton}
                  aria-label={view === "days" ? "Next month" : "Next year"}
                  onClick={() => setCursor((c) => (view === "days" ? shiftMonths(c, 1) : shiftMonths(c, 12)))}
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>

              {view === "days" ? (
                <div key={monthKey} className="fade-in" role="grid" aria-label={formatMonth(cursor)} onKeyDown={onGridKeyDown}>
                  <div className="mb-1 grid grid-cols-7" role="row">
                    {WEEKDAYS.map((d) => (
                      <span key={d} role="columnheader" className="flex h-8 items-center justify-center text-[11px] font-medium text-ink-faint">
                        {d}
                      </span>
                    ))}
                  </div>
                  {Array.from({ length: 6 }, (_, week) => (
                    <div key={week} className="grid grid-cols-7" role="row">
                      {cells.slice(week * 7, week * 7 + 7).map((d) => {
                        const selected = d === value;
                        const isToday = d === today;
                        const outside = d.slice(0, 7) !== monthKey;
                        const enabled = inRange(d, min, max);
                        return (
                          <button
                            key={d}
                            type="button"
                            role="gridcell"
                            data-date={d}
                            tabIndex={d === cursor ? 0 : -1}
                            disabled={!enabled}
                            aria-selected={selected}
                            aria-current={isToday ? "date" : undefined}
                            aria-label={formatLong(d)}
                            onClick={() => choose(d)}
                            className={cn(
                              "mx-auto flex size-9 items-center justify-center rounded-lg text-sm tabular-nums transition active:scale-90",
                              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                              selected
                                ? "bg-accent-strong font-semibold text-accent-ink shadow-md shadow-black/20"
                                : cn(
                                    "hover:bg-hover",
                                    isToday && "font-semibold text-accent ring-1 ring-accent/40",
                                    !isToday && (outside ? "text-ink-faint/60" : "text-ink"),
                                  ),
                              !enabled && "cursor-not-allowed opacity-30 hover:bg-transparent",
                            )}
                          >
                            {parts(d).day}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                <div key={`year-${cursorYear}`} className="fade-in grid grid-cols-3 gap-1.5 py-1">
                  {Array.from({ length: 12 }, (_, i) => {
                    const month = i + 1;
                    const target = inMonth(cursor, cursorYear, month);
                    const enabled = !(min && target.slice(0, 7) < min.slice(0, 7)) && !(max && target.slice(0, 7) > max.slice(0, 7));
                    const current = month === cursorMonth;
                    return (
                      <button
                        key={month}
                        type="button"
                        disabled={!enabled}
                        aria-pressed={current}
                        onClick={() => {
                          setCursor(clampDate(target, min, max));
                          setView("days");
                        }}
                        className={cn(
                          "h-10 rounded-lg text-sm font-medium transition active:scale-95",
                          current ? "bg-accent/15 text-accent" : "text-ink hover:bg-hover",
                          !enabled && "cursor-not-allowed opacity-30 hover:bg-transparent",
                        )}
                      >
                        {MONTH_SHORT.format(Date.UTC(cursorYear, i, 1))}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-2 flex items-center justify-between border-t border-line pt-2.5">
                {clearable && value ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(null);
                      close();
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-hover hover:text-ink"
                  >
                    Clear
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={!inRange(today, min, max)}
                  onClick={() => choose(today)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  Today
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
