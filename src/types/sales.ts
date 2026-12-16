/** ISO calendar date, `YYYY-MM-DD`. */
export type ISODate = string;
/** ISO-8601 timestamp. */
export type ISODateTime = string;

export type ReportKind = "calling" | "lead_generation";
export type Granularity = "daily" | "weekly" | "monthly";
/** admin: sees and manages the floors they are on (every floor, if `allFloors`) · team-leader: leads their floors · employee: files their own reports. */
export type UserRole = "admin" | "team-leader" | "employee";
/** invited: set up pending (can't sign in yet) · active · disabled: kept for history, can't sign in. */
export type UserStatus = "invited" | "active" | "disabled";

/** Who is signed in. `userId` is also the employee id on that person's reports. */
export interface Session {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  /** Admins only: they can see and manage every floor, including ones added later. `floorIds` is then empty. */
  allFloors: boolean;
  /** The floors this person is assigned to. At least one unless `allFloors`. */
  floorIds: string[];
  /** The hidden owner account (see `server/owner.ts`). It is an admin, but isn't a person who files reports. */
  owner?: true;
}

/** A floor: one of the company's offices (a state). Admins add, rename and delete them. */
export interface Floor {
  id: string;
  name: string;
  /** People assigned to this floor directly (admins with access to every floor aren't counted). */
  people: number;
}

/** An account as the admin's user-management screen sees it (never includes credentials). */
export interface UserAccount {
  id: string;
  email: string;
  name: string;
  initials: string;
  color: string;
  role: UserRole;
  allFloors: boolean;
  floorIds: string[];
  /** The sheet this person usually files (optional). Everyone can file both. */
  focus: ReportKind | null;
  status: UserStatus;
  invitedBy: string | null;
  /** For invited users: when the current invitation link stops working. */
  inviteExpiresAt: ISODateTime | null;
  lastLoginAt: ISODateTime | null;
  createdAt: ISODateTime;
}

export interface Employee {
  id: string;
  name: string;
  /** Only used to find people by email in search boxes. Missing for people whose account is gone. */
  email?: string;
  initials: string;
  /** Avatar background colour (hex). */
  color: string;
  role: UserRole;
  allFloors: boolean;
  floorIds: string[];
  /** The sheet this person usually reports on, if any. Only used to know whose report is still missing today: anyone can file either. */
  focus: ReportKind | null;
  /** Only active accounts appear in pickers and charts; deactivated people keep their past reports. */
  active: boolean;
  /** The account no longer exists; only the name saved on their reports is left. */
  deleted?: boolean;
}

/** Calling sheet: No. of call, Total VM, Total Connected, Closing for Today, Tomorrow Prospect, Total Collection, Pending Payments. */
export type CallingMetrics = {
  calls: number;
  voicemails: number;
  connected: number;
  closingToday: number;
  tomorrowProspects: number;
  collection: number;
  /** Money still owed on deals, e.g. a candidate who has paid only half so far. Reports saved before this existed have 0. */
  pendingPayments: number;
};

/**
 * Lead generation sheet: No. of Credit Use, Leads from LinkedIn, Leads from Recruiter,
 * Total Generation, No. of Closing, Tomorrow Prospect.
 */
export type LeadGenMetrics = {
  creditsUsed: number;
  linkedinLeads: number;
  recruiterLeads: number;
  /** Fills in as LinkedIn + Recruiter, but can be overridden by hand (e.g. leads from other sources). */
  totalGeneration: number;
  closings: number;
  tomorrowProspects: number;
};

export interface MetricsByKind {
  calling: CallingMetrics;
  lead_generation: LeadGenMetrics;
}

export interface ReportOf<K extends ReportKind> {
  /** Deterministic: one report per employee, kind and date. */
  id: string;
  kind: K;
  employeeId: string;
  /** The person's name when the report was filed. Only used to label it if their account is later deleted. */
  employeeName?: string;
  date: ISODate;
  metrics: MetricsByKind[K];
  submittedAt: ISODateTime;
  /** Set when an admin edits the report after submission. */
  updatedAt: ISODateTime | null;
  updatedBy: string | null;
}

export type CallingReport = ReportOf<"calling">;
export type LeadGenReport = ReportOf<"lead_generation">;
export type Report = CallingReport | LeadGenReport;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** What a form produces; the repository assigns id and timestamps. */
export type NewReportInput = DistributiveOmit<Report, "id" | "employeeName" | "submittedAt" | "updatedAt" | "updatedBy">;

export interface DateRange {
  from: ISODate | null;
  to: ISODate | null;
}

/** Numeric view of a report (metrics plus derived columns such as total generation). */
export type MetricValues = Record<string, number>;
