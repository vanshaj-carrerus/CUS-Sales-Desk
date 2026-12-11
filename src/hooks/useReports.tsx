"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "@/hooks/useSession";
import { FORMER_EMPLOYEE_COLOR, initialsFor } from "@/lib/employees";
import { createApiRepository } from "@/lib/reportsRepository";
import type { Employee, NewReportInput, Report, Session } from "@/types/sales";

type LoadStatus = "loading" | "ready" | "error";

interface ReportsContextValue {
  loadStatus: LoadStatus;
  /** Active employees: what pickers, trackers and charts should list. */
  employees: Employee[];
  reports: Report[];
  /** Looks up anyone, including deactivated employees whose old reports are still on screen. */
  getEmployee: (id: string) => Employee | undefined;
  submitReport: (input: NewReportInput) => Promise<Report>;
  updateReport: (report: Report) => Promise<Report>;
  /** Admins only (the server refuses anyone else). */
  deleteReport: (id: string) => Promise<void>;
}

const ReportsContext = createContext<ReportsContextValue | null>(null);

/** Data is loaded per signed-in identity, so switching user never shows the previous person's reports. */
function keyFor(session: Session | null | undefined): string | undefined {
  if (session === undefined) return undefined;
  if (session === null) return "signed-out";
  // Floors are part of the identity: moving someone to another floor changes whose data they get.
  return `${session.role}:${session.userId}:${session.allFloors ? "*" : session.floorIds.join(",")}`;
}

type Loaded = { key: string; failed: false; employees: Employee[]; reports: Report[] } | { key: string; failed: true };

export function ReportsProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const [repo] = useState(createApiRepository);
  const [state, setState] = useState<Loaded | null>(null);

  const key = keyFor(session);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    // Signed out there is nothing to load: the API only answers signed-in users.
    const load = key === "signed-out" ? Promise.resolve<[Employee[], Report[]]>([[], []]) : Promise.all([repo.listEmployees(), repo.listReports()]);
    load
      .then(([employees, reports]) => {
        if (!cancelled) setState({ key, failed: false, employees, reports });
      })
      .catch(() => {
        if (!cancelled) setState({ key, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [repo, key]);

  // Anything loaded for a different identity counts as not loaded yet.
  const current = state && state.key === key ? state : null;
  const loadStatus: LoadStatus = !current ? "loading" : current.failed ? "error" : "ready";
  const allEmployees = useMemo(() => (current && !current.failed ? current.employees : []), [current]);
  const reports = useMemo(() => (current && !current.failed ? current.reports : []), [current]);
  const employees = useMemo(() => allEmployees.filter((e) => e.active), [allEmployees]);

  // People whose account is gone but whose reports remain: labelled from the name saved on the report, with the
  // default colour. They are only ever looked up (to label a row), never listed in pickers or charts.
  const former = useMemo(() => {
    const known = new Set(allEmployees.map((e) => e.id));
    const map = new Map<string, Employee>();
    for (const r of reports) {
      if (r.employeeName && !known.has(r.employeeId) && !map.has(r.employeeId)) {
        map.set(r.employeeId, { id: r.employeeId, name: r.employeeName, initials: initialsFor(r.employeeName), color: FORMER_EMPLOYEE_COLOR, role: "employee", allFloors: false, floorIds: [], focus: null, active: false, deleted: true });
      }
    }
    return map;
  }, [allEmployees, reports]);

  const upsert = useCallback((report: Report) => {
    setState((prev) => {
      if (!prev || prev.failed) return prev;
      const exists = prev.reports.some((r) => r.id === report.id);
      return {
        ...prev,
        reports: exists ? prev.reports.map((r) => (r.id === report.id ? report : r)) : [report, ...prev.reports],
      };
    });
    return report;
  }, []);

  const submitReport = useCallback(async (input: NewReportInput) => upsert(await repo.submitReport(input)), [repo, upsert]);
  const updateReport = useCallback(async (report: Report) => upsert(await repo.updateReport(report)), [repo, upsert]);
  const deleteReport = useCallback(
    async (id: string) => {
      await repo.deleteReport(id);
      setState((prev) => (!prev || prev.failed ? prev : { ...prev, reports: prev.reports.filter((r) => r.id !== id) }));
    },
    [repo],
  );

  const value = useMemo<ReportsContextValue>(
    () => ({
      loadStatus,
      employees,
      reports,
      getEmployee: (id) => allEmployees.find((e) => e.id === id) ?? former.get(id),
      submitReport,
      updateReport,
      deleteReport,
    }),
    [loadStatus, employees, reports, allEmployees, former, submitReport, updateReport, deleteReport],
  );

  return <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>;
}

export function useReports(): ReportsContextValue {
  const ctx = useContext(ReportsContext);
  if (!ctx) throw new Error("useReports must be used inside <ReportsProvider>");
  return ctx;
}
