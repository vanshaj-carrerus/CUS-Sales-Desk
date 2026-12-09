"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 700;
/** prefix, number, suffix: "$1,200" -> "$" "1,200" "", "38.5%" -> "" "38.5" "%". */
const PARSE = /^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(.*)$/;

export function parseFigure(text: string) {
  const m = PARSE.exec(text);
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return { prefix: m[1], suffix: m[3], n, decimals: (m[2].split(".")[1] ?? "").length, grouped: m[2].includes(",") };
}

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Shows an already-formatted figure ("$1,200", "38.5%", "147") and counts up to it when it appears or changes.
 * Purely cosmetic: the final text is always exactly `value`, screen readers get `value` straight away, and people
 * who prefer reduced motion just see the number. Text that has no number in it is shown as is.
 */
export function CountUp({ value }: { value: string }) {
  const parsed = parseFigure(value);
  // null means "show the real value". The first render starts at 0 so the count begins from nothing.
  const [current, setCurrent] = useState<number | null>(() => (parsed && !prefersReducedMotion() ? 0 : null));
  const last = useRef(0);

  useEffect(() => {
    const target = parseFigure(value);
    if (!target || prefersReducedMotion()) return;
    const from = last.current;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= now;
      const p = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - (1 - p) ** 3;
      const next = from + (target.n - from) * eased;
      last.current = p < 1 ? next : target.n;
      setCurrent(p < 1 ? next : null);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const text =
    current === null || !parsed
      ? value
      : `${parsed.prefix}${current.toLocaleString("en-US", { minimumFractionDigits: parsed.decimals, maximumFractionDigits: parsed.decimals, useGrouping: parsed.grouped })}${parsed.suffix}`;

  return (
    <>
      <span aria-hidden>{text}</span>
      <span className="sr-only">{value}</span>
    </>
  );
}
