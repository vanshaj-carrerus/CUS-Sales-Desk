import { COLUMNS } from "@/lib/reportConfig";
import { ROLE_LABEL } from "@/lib/permissions";
import type { ReportKind, UserRole } from "@/types/sales";

/**
 * The layout of the workbook, in one place so what the export writes is exactly what the import reads.
 * Headers are matched ignoring case and extra spaces; columns the import doesn't need are simply ignored.
 */

export const ALL_FLOORS_LABEL = "All floors";
/** Several floors in one cell. */
export const FLOOR_SEPARATOR = ";";

export const FOCUS_LABEL: Record<ReportKind, string> = { calling: "Calling", lead_generation: "Lead generation" };

export const FLOOR_COLUMNS = { name: "Name", people: "People" } as const;

export const EMPLOYEE_COLUMNS = {
  name: "Name",
  email: "Email",
  role: "Role",
  floors: "Floors",
  focus: "Usually files",
  status: "Status",
  lastLogin: "Last sign-in",
  created: "Created",
} as const;

export const REPORT_COLUMNS = {
  date: "Date",
  employee: "Employee",
  email: "Employee email",
  submitted: "Submitted at",
  edited: "Last edited at",
  editedBy: "Edited by",
} as const;

export const reportMetricColumns = (kind: ReportKind) => COLUMNS[kind];

export const normalizeHeader = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

/** Role as written in the sheet → the role it stands for. Accepts the labels shown in the app and the stored names. */
export function parseRole(value: string): UserRole | null {
  const v = normalizeHeader(value).replace(/[-_]/g, " ");
  for (const [role, label] of Object.entries(ROLE_LABEL) as Array<[UserRole, string]>) {
    if (v === label.toLowerCase() || v === role.replace(/-/g, " ")) return role;
  }
  return null;
}

export function parseFocus(value: string): ReportKind | null | undefined {
  const v = normalizeHeader(value).replace(/[-_]/g, " ");
  if (!v) return null;
  if (v === "calling") return "calling";
  if (v === "lead generation") return "lead_generation";
  return undefined; // not understood
}

export const ABOUT_SHEET = "About";
