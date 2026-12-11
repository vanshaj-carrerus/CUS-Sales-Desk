import type { BackgroundInfo, UserSettings } from "@/lib/appearance";
import type { Dataset, ExportSchedule, ImportResult } from "@/lib/dataTransfer";
import type { Floor, ISODate, Employee, NewReportInput, Report, ReportKind, Session, UserAccount, UserRole } from "@/types/sales";

/**
 * The only seam between the UI and wherever reports live: here, the REST API
 * backed by MongoDB (see `src/app/api`). Components never call `fetch` themselves.
 */
export interface ReportsRepository {
  /** Admins and team leaders: the people on their floors (everyone, for an admin with every floor). Employees: just themselves. */
  listEmployees(): Promise<Employee[]>;
  /** The reports of those same people. */
  listReports(): Promise<Report[]>;
  /** File a daily report (your own, or for someone on your floors if you are an admin or team leader). One per person, kind and date. */
  submitReport(input: NewReportInput): Promise<Report>;
  /** Correction of an existing report's numbers. */
  updateReport(report: Report): Promise<Report>;
  /** Admins only. */
  deleteReport(id: string): Promise<void>;
}

/** Error carrying the message the API sent back, so it can be shown to the user as is. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  const isForm = init.body instanceof FormData;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      // A FormData body sets its own multipart header (with the boundary).
      headers: init.body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    throw new ApiRequestError("Can't reach the server. Check your connection and try again.", 0);
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : "Something went wrong. Please try again.";
    throw new ApiRequestError(message, response.status);
  }
  return data as T;
}

export function createApiRepository(): ReportsRepository {
  return {
    async listEmployees() {
      return (await api<{ employees: Employee[] }>("/api/employees")).employees;
    },

    async listReports() {
      return (await api<{ reports: Report[] }>("/api/reports")).reports;
    },

    async submitReport(input) {
      return (await api<{ report: Report }>("/api/reports", { method: "POST", body: input })).report;
    },

    async updateReport(report) {
      return (await api<{ report: Report }>(`/api/reports/${encodeURIComponent(report.id)}`, { method: "PATCH", body: { metrics: report.metrics } })).report;
    },

    async deleteReport(id) {
      await api(`/api/reports/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };
}

// --------------------------------------------------------------------------
// Auth
// --------------------------------------------------------------------------

export interface Credentials {
  email: string;
  password: string;
}

export const authApi = {
  /** The signed-in session (or null) plus the server's date for "today". */
  current(): Promise<{ session: Session | null; today: ISODate }> {
    return api("/api/auth/session");
  },
  async signIn(credentials: Credentials): Promise<Session> {
    return (await api<{ session: Session }>("/api/auth/login", { method: "POST", body: credentials })).session;
  },
  async signOut(): Promise<void> {
    await api("/api/auth/logout", { method: "POST" });
  },
};

export interface InvitePreview {
  name: string;
  email: string;
  /** "password": choose one · "verify": a code has been emailed, enter it. */
  step: "password" | "verify";
}

/** The invitation flow, driven by the token in the emailed link. */
export const inviteApi = {
  preview(token: string): Promise<InvitePreview> {
    return api<InvitePreview>(`/api/auth/invite/preview?token=${encodeURIComponent(token)}`);
  },
  accept(token: string, password: string): Promise<{ email: string; emailSent: boolean; emailError?: string }> {
    return api("/api/auth/invite/accept", { method: "POST", body: { token, password } });
  },
  async resendCode(token: string): Promise<void> {
    await api("/api/auth/invite/resend", { method: "POST", body: { token } });
  },
  async verify(token: string, code: string): Promise<Session> {
    return (await api<{ session: Session }>("/api/auth/invite/verify", { method: "POST", body: { token, code } })).session;
  },
};

// --------------------------------------------------------------------------
// User management (admins and team leaders, for the people on their floors)
// --------------------------------------------------------------------------

export interface NewUserInput {
  name: string;
  email: string;
  role: UserRole;
  focus?: ReportKind | null;
  /** Admins with every floor only. Otherwise at least one floor id is required. */
  allFloors?: boolean;
  floorIds?: string[];
}

export interface UserPatchInput {
  name?: string;
  email?: string;
  role?: UserRole;
  /** null clears it. */
  focus?: ReportKind | null;
  status?: "active" | "disabled";
  allFloors?: boolean;
  /** The floors to set, among the ones you can assign; the person's other floors stay as they are. */
  floorIds?: string[];
}

/** Mutations that may send an email report back whether it went out, so the UI never claims a send that failed. */
export interface UserMutation {
  user: UserAccount;
  emailSent?: boolean;
  emailError?: string;
}

export const usersApi = {
  async list(): Promise<UserAccount[]> {
    return (await api<{ users: UserAccount[] }>("/api/users")).users;
  },
  create(input: NewUserInput): Promise<UserMutation> {
    return api<UserMutation>("/api/users", { method: "POST", body: input });
  },
  update(id: string, patch: UserPatchInput): Promise<UserMutation> {
    return api<UserMutation>(`/api/users/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });
  },
  resendInvite(id: string): Promise<UserMutation> {
    return api<UserMutation>(`/api/users/${encodeURIComponent(id)}/invite`, { method: "POST" });
  },
  async remove(id: string, withReports: boolean): Promise<void> {
    await api(`/api/users/${encodeURIComponent(id)}${withReports ? "?withReports=true" : ""}`, { method: "DELETE" });
  },
};

// --------------------------------------------------------------------------
// Floors
// --------------------------------------------------------------------------

export const floorsApi = {
  /** The floors you can see: all of them for an admin with every floor, otherwise yours. */
  async list(): Promise<Floor[]> {
    return (await api<{ floors: Floor[] }>("/api/floors")).floors;
  },
  async create(name: string): Promise<Floor> {
    return (await api<{ floor: Floor }>("/api/floors", { method: "POST", body: { name } })).floor;
  },
  async rename(id: string, name: string): Promise<void> {
    await api(`/api/floors/${encodeURIComponent(id)}`, { method: "PATCH", body: { name } });
  },
  async remove(id: string): Promise<void> {
    await api(`/api/floors/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};

// --------------------------------------------------------------------------
// Import / export (Excel)
// --------------------------------------------------------------------------

export const dataApi = {
  /** Downloads the chosen data as a workbook. Returns the file and the name the server gave it. */
  async export(datasets: readonly Dataset[], range: { from?: string; to?: string } = {}): Promise<{ blob: Blob; filename: string }> {
    const params = new URLSearchParams({ datasets: datasets.join(",") });
    if (range.from) params.set("from", range.from);
    if (range.to) params.set("to", range.to);
    let response: Response;
    try {
      response = await fetch(`/api/data/export?${params}`, { cache: "no-store" });
    } catch {
      throw new ApiRequestError("Can't reach the server. Check your connection and try again.", 0);
    }
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);
      const message = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string" ? data.error : "Couldn't export the data. Please try again.";
      throw new ApiRequestError(message, response.status);
    }
    const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1];
    return { blob: await response.blob(), filename: name ?? "cus-sales-desk.xlsx" };
  },
  /** `dryRun`: only check the file and say what importing it would do. */
  importFile(file: File, datasets: readonly Dataset[], options: { overwrite: boolean; dryRun: boolean }): Promise<ImportResult> {
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("datasets", datasets.join(","));
    if (options.overwrite) form.append("overwrite", "true");
    return api<ImportResult>(`/api/data/import?dryRun=${options.dryRun}`, { method: "POST", body: form });
  },
  async getSchedule(): Promise<ExportSchedule> {
    return (await api<{ schedule: ExportSchedule }>("/api/data/schedule")).schedule;
  },
  async saveSchedule(schedule: Pick<ExportSchedule, "enabled" | "frequency" | "datasets" | "reportRange">): Promise<ExportSchedule> {
    return (await api<{ schedule: ExportSchedule }>("/api/data/schedule", { method: "PUT", body: schedule })).schedule;
  },
  /** Emails the signed-in admin a sample of the scheduled export. */
  async sendTest(): Promise<string> {
    return (await api<{ sentTo: string }>("/api/data/schedule/test", { method: "POST" })).sentTo;
  },
};

// --------------------------------------------------------------------------
// Settings (each user's own look and feel)
// --------------------------------------------------------------------------

export const settingsApi = {
  get(): Promise<{ settings: UserSettings; backgrounds: BackgroundInfo[]; tourSeen: boolean }> {
    return api("/api/settings");
  },
  async save(settings: UserSettings): Promise<UserSettings> {
    return (await api<{ settings: UserSettings }>("/api/settings", { method: "PUT", body: settings })).settings;
  },
  async upload(image: Blob, name: string): Promise<BackgroundInfo> {
    const form = new FormData();
    form.append("file", image, name);
    return (await api<{ image: BackgroundInfo }>("/api/settings/backgrounds", { method: "POST", body: form })).image;
  },
  async remove(id: string): Promise<void> {
    await api(`/api/settings/backgrounds/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async markTourSeen(): Promise<void> {
    await api("/api/settings/tour", { method: "POST" });
  },
};
