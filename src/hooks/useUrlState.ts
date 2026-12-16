"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Filter values that live in the page URL (`?range=30&employee=…`), so a refresh keeps them and the link can be
 * shared. A value equal to its default is left out of the URL to keep links short. Updates use `replaceState`, so
 * filtering doesn't pile up history entries or refetch anything.
 *
 * Pages that use this must sit inside a <Suspense> boundary (`useSearchParams` requires one).
 */
export function useUrlParams() {
  const searchParams = useSearchParams();

  const get = useCallback((key: string) => searchParams.get(key), [searchParams]);

  /** Sets or (with `null`) removes several params in one URL update. */
  const set = useCallback((updates: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }, []);

  return { get, set };
}

/** One filter in the URL. Anything missing or not accepted by `isValid` reads as `fallback`. */
export function useUrlState<T extends string>(
  key: string,
  fallback: T,
  isValid?: (value: string) => boolean,
): [T, (value: T) => void] {
  const { get, set } = useUrlParams();
  const raw = get(key);
  const value = (raw !== null && (!isValid || isValid(raw)) ? raw : fallback) as T;
  const setValue = useCallback((next: T) => set({ [key]: next === fallback ? null : next }), [set, key, fallback]);
  return [value, setValue];
}

/**
 * A free-text filter (a search box) kept in the URL. The box edits local state so typing never lags behind the URL;
 * the URL just mirrors it, and is read once when the page opens.
 */
export function useUrlText(key: string): [string, (value: string) => void] {
  const { get, set } = useUrlParams();
  const [value, setValue] = useState(() => get(key) ?? "");
  const update = useCallback(
    (next: string) => {
      setValue(next);
      set({ [key]: next.trim() ? next : null });
    },
    [set, key],
  );
  return [value, update];
}

/** Case-insensitive match of a search box against any of the given fields; an empty search matches everything. */
export function matchesSearch(query: string, ...fields: Array<string | undefined>): boolean {
  const q = query.trim().toLowerCase();
  return !q || fields.some((f) => f?.toLowerCase().includes(q));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (value: string | null): value is string => value !== null && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
