import type { BackgroundInfo, UserSettings } from "@/lib/appearance";
import type { ISODate, Employee, NewReportInput, Report, ReportKind, Session, UserAccount, UserRole } from "@/types/sales";

/**
 * The only seam between the UI and wherever reports live: here, the REST API
 * backed by MongoDB (see `src/app/api`). Components never call `fetch` themselves.
 */
export interface ReportsRepository {
  /** Admins: every employee. Employees: just themselves. */
  listEmployees(): Promise<Employee[]>;
  /** Admins get every report; employees get their own. */
  listReports(): Promise<Report[]>;
  /** Employees file their own daily report. One per employee, kind and date. */
  submitReport(input: NewReportInput): Promise<Report>;
  /** Admin correction of an existing report's numbers. */
  updateReport(report: Report): Promise<Report>;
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
// User management (admin)
// --------------------------------------------------------------------------

export interface NewUserInput {
  name: string;
  email: string;
  role: UserRole;
  focus?: ReportKind | null;
}

export interface UserPatchInput {
  name?: string;
  email?: string;
  role?: UserRole;
  /** null clears it. */
  focus?: ReportKind | null;
  status?: "active" | "disabled";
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
