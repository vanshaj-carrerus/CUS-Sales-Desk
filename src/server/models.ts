import type { Binary } from "mongodb";
import type { UserSettings } from "@/lib/appearance";
import type { Employee, Report, ReportKind, Session, UserAccount, UserRole, UserStatus } from "@/types/sales";
import type { CallingMetrics, LeadGenMetrics } from "@/types/sales";

export const COLLECTIONS = {
  users: "users",
  reports: "reports",
  loginAttempts: "login_attempts",
  userSettings: "user_settings",
  userBackgrounds: "user_backgrounds",
} as const;

/**
 * Id of the owner account. It exists only in the server environment (`OWNER_EMAIL` / `OWNER_PASSWORD`), never as a
 * document in the users collection, so no screen can list, edit or delete it. Real ids are UUIDs, so none can clash.
 */
export const OWNER_ID = "owner";

/** Stored shape of a person who can sign in. Credential fields never leave the server. */
export interface UserDoc {
  /** Also the `employeeId` on this person's reports. */
  _id: string;
  /** Lower-cased and unique. */
  email: string;
  name: string;
  initials: string;
  color: string;
  role: UserRole;
  /** Optional label: the sheet they usually file. Doesn't restrict what they can file. */
  focus: ReportKind | null;
  status: UserStatus;
  /** `scrypt$<salt>$<hash>` (see crypto.ts). Null until the invitation is accepted. */
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  /** A newly chosen password, held here until the emailed code is confirmed. Then it replaces `passwordHash`. */
  pendingPasswordHash: string | null;
  /** Bumped on password change, disable and re-verification: every older session cookie stops working. */
  sessionVersion: number;
  /** SHA-256 of the invitation token in the emailed link. */
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
  /** Pending email-verification code (keyed hash), its expiry, wrong-guess count and last send time. */
  otpHash: string | null;
  otpExpiresAt: Date | null;
  otpAttempts: number;
  otpSentAt: Date | null;
  /** Name of the admin who invited them. */
  invitedBy: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Every optional field of a new account, empty. Spread first, then set what applies. */
export const BLANK_USER = {
  passwordHash: null,
  pendingPasswordHash: null,
  emailVerifiedAt: null,
  sessionVersion: 0,
  inviteTokenHash: null,
  inviteExpiresAt: null,
  otpHash: null,
  otpExpiresAt: null,
  otpAttempts: 0,
  otpSentAt: null,
  invitedBy: null,
  lastLoginAt: null,
} satisfies Partial<UserDoc>;

interface ReportDocBase {
  /** Deterministic `${kind}-${date}-${employeeId}`, so the primary key also enforces one report per employee, kind and day. */
  _id: string;
  employeeId: string;
  /** The person's name when they filed it. Absent on reports filed before this was recorded. */
  employeeName?: string;
  /** Calendar day, `YYYY-MM-DD`. Kept as a string so it never shifts with time zones. */
  date: string;
  submittedAt: Date;
  updatedAt: Date | null;
  updatedBy: string | null;
}

export type ReportDoc =
  | (ReportDocBase & { kind: "calling"; metrics: CallingMetrics })
  | (ReportDocBase & { kind: "lead_generation"; metrics: LeadGenMetrics });

/** One document per user: their look and feel. */
export interface UserSettingsDoc {
  /** The user's id. */
  _id: string;
  settings: UserSettings;
  /** When they finished or skipped the first-login tour. Absent until then. */
  tourSeenAt?: Date | null;
  updatedAt: Date;
}

/** An image a user uploaded to use as their background. Only that user can read or delete it. */
export interface BackgroundDoc {
  _id: string;
  userId: string;
  name: string;
  /** Detected from the file's bytes, never taken from the request. */
  mime: "image/jpeg" | "image/png" | "image/webp";
  size: number;
  data: Binary;
  createdAt: Date;
}

/** Failed-login counter. Documents expire on their own via a TTL index on `expiresAt`. */
export interface LoginAttemptDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

export const reportId = (kind: ReportKind, date: string, employeeId: string) => `${kind}-${date}-${employeeId}`;

/** The people reports belong to (admins included); only active ones are listed in pickers and charts. */
export function toEmployee(doc: UserDoc): Employee {
  return {
    id: doc._id,
    name: doc.name,
    initials: doc.initials,
    color: doc.color,
    focus: doc.focus,
    active: doc.status === "active",
  };
}

export function toAccount(doc: UserDoc): UserAccount {
  return {
    id: doc._id,
    email: doc.email,
    name: doc.name,
    initials: doc.initials,
    color: doc.color,
    role: doc.role,
    focus: doc.focus,
    status: doc.status,
    invitedBy: doc.invitedBy,
    inviteExpiresAt: doc.status === "invited" && doc.inviteExpiresAt ? doc.inviteExpiresAt.toISOString() : null,
    lastLoginAt: doc.lastLoginAt ? doc.lastLoginAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export function toSession(doc: UserDoc): Session {
  return { userId: doc._id, name: doc.name, email: doc.email, role: doc.role, ...(doc._id === OWNER_ID ? { owner: true as const } : {}) };
}

export function toReport(doc: ReportDoc): Report {
  return {
    id: doc._id,
    kind: doc.kind,
    employeeId: doc.employeeId,
    ...(doc.employeeName ? { employeeName: doc.employeeName } : {}),
    date: doc.date,
    // Lead reports saved before the total was editable don't store it: they used LinkedIn + Recruiter.
    metrics:
      doc.kind === "lead_generation"
        ? { ...doc.metrics, totalGeneration: doc.metrics.totalGeneration ?? doc.metrics.linkedinLeads + doc.metrics.recruiterLeads }
        : doc.metrics,
    submittedAt: doc.submittedAt.toISOString(),
    updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : null,
    updatedBy: doc.updatedBy,
  } as Report;
}
