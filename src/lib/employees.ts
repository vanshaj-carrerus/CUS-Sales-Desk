/** Avatar colours handed out to employees in turn. */
export const EMPLOYEE_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#d946ef", "#f59e0b", "#f43f5e", "#8b5cf6", "#14b8a6"] as const;

/** Avatar colour for someone whose account has been deleted. */
export const FORMER_EMPLOYEE_COLOR = "#64748b";

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.trim().slice(0, 2)).toUpperCase();
}

/** Stable id derived from the name, e.g. "Md Sakib" -> "emp-md-sakib". */
export function employeeIdFor(name: string): string {
  return `emp-${name.trim().toLowerCase().replace(/\s+/g, "-")}`;
}
