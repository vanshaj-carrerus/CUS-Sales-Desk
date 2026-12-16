"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSession } from "@/hooks/useSession";
import { useUrlState } from "@/hooks/useUrlState";
import { floorsApi } from "@/lib/reportsRepository";
import type { Employee, Floor, Report, Session } from "@/types/sales";

type LoadStatus = "loading" | "ready" | "error";

interface FloorsContextValue {
  loadStatus: LoadStatus;
  /** The floors this person can see: every floor for an admin with all of them, otherwise the ones they are on. */
  floors: Floor[];
  /** Fetches the list again, e.g. after adding, renaming or deleting a floor. */
  refresh: () => Promise<void>;
}

const FloorsContext = createContext<FloorsContextValue | null>(null);

/** Loaded per signed-in identity (and per set of floors), like the reports. */
function keyFor(session: Session | null | undefined): string | undefined {
  if (session === undefined) return undefined;
  if (session === null) return "signed-out";
  return `${session.userId}:${session.allFloors ? "*" : session.floorIds.join(",")}`;
}

type Loaded = { key: string; failed: false; floors: Floor[] } | { key: string; failed: true };

export function FloorsProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [state, setState] = useState<Loaded | null>(null);
  const key = keyFor(session);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    // Signed out there is nothing to load: the API only answers signed-in users.
    const load = key === "signed-out" ? Promise.resolve<Floor[]>([]) : floorsApi.list();
    load
      .then((floors) => {
        if (!cancelled) setState({ key, failed: false, floors });
      })
      .catch(() => {
        if (!cancelled) setState({ key, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const refresh = useCallback(async () => {
    if (!key || key === "signed-out") return;
    try {
      const floors = await floorsApi.list();
      setState({ key, failed: false, floors });
    } catch {
      // Keep what is on screen; the next load or action reports the problem.
    }
  }, [key]);

  const current = state && state.key === key ? state : null;
  const value = useMemo<FloorsContextValue>(
    () => ({
      loadStatus: !current ? "loading" : current.failed ? "error" : "ready",
      floors: current && !current.failed ? current.floors : [],
      refresh,
    }),
    [current, refresh],
  );
  return <FloorsContext.Provider value={value}>{children}</FloorsContext.Provider>;
}

export function useFloors(): FloorsContextValue {
  const ctx = useContext(FloorsContext);
  if (!ctx) throw new Error("useFloors must be used inside <FloorsProvider>");
  return ctx;
}

/**
 * A floor picker for the dashboard and report screens: narrows the people and reports to one floor. It only offers
 * itself to someone who has more than one floor to choose between.
 */
export function useFloorFilter(employees: Employee[], reports: Report[]) {
  const { session } = useSession();
  const { floors } = useFloors();
  // Kept in the URL (?floor=…) so the choice survives a refresh and can be shared.
  const [chosen, setChosen] = useUrlState<string>("floor", "all");
  // A floor that has since gone away counts as "all".
  const floorId = floors.some((f) => f.id === chosen) ? chosen : "all";

  const scoped = useMemo(() => {
    if (floorId === "all") return { employees, reports };
    const people = employees.filter((e) => e.floorIds.includes(floorId));
    const ids = new Set(people.map((e) => e.id));
    return { employees: people, reports: reports.filter((r) => ids.has(r.employeeId)) };
  }, [employees, reports, floorId]);

  const options = useMemo(
    () => [{ value: "all", label: session?.allFloors ? "All floors" : "All my floors" }, ...floors.map((f) => ({ value: f.id, label: f.name }))],
    [floors, session?.allFloors],
  );

  return { floorId, setFloorId: setChosen, options, show: floors.length > 1, ...scoped };
}

/**
 * Names the floors a person is on ("Delhi, Mumbai", or "All floors"), for labelling rows. Returns null when the
 * signed-in person only has one floor to look at, so single-floor teams don't get a label on every row.
 */
export function useFloorLabel(): ((employee: Pick<Employee, "allFloors" | "floorIds" | "deleted">) => string) | null {
  const { floors } = useFloors();
  const names = useMemo(() => new Map(floors.map((f) => [f.id, f.name])), [floors]);
  return useMemo(() => {
    if (floors.length < 2) return null;
    return (employee) => {
      if (employee.allFloors) return "All floors";
      return employee.floorIds.map((id) => names.get(id)).filter((n): n is string => !!n).join(", ");
    };
  }, [floors.length, names]);
}
