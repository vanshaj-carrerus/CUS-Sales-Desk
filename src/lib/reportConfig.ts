import {
  Banknote,
  CalendarClock,
  CreditCard,
  Hourglass,
  Handshake,
  BriefcaseBusiness,
  PhoneCall,
  PhoneIncoming,
  Users,
  Voicemail,
  Sigma,
  type LucideIcon,
} from "lucide-react";
import type { CallingMetrics, LeadGenMetrics, MetricValues, Report, ReportKind } from "@/types/sales";

/** Single place to change the currency shown for "Total Collection". */
export const CURRENCY = "$";

export const KIND_META: Record<ReportKind, { label: string; title: string; description: string; path: string }> = {
  calling: {
    label: "Calling",
    title: "Calling report",
    description: "Log calls, voicemails, connects, closings and collections for the day.",
    path: "/calling",
  },
  lead_generation: {
    label: "Lead generation",
    title: "Lead generation report",
    description: "Log credits used, leads by source, closings and tomorrow's prospects.",
    path: "/lead-generation",
  },
};

export const REPORT_KINDS: readonly ReportKind[] = ["calling", "lead_generation"];

export interface FieldDef<M> {
  key: keyof M & string;
  label: string;
  icon: LucideIcon;
  max: number;
  money?: boolean;
}

export const CALLING_FIELDS: ReadonlyArray<FieldDef<CallingMetrics>> = [
  { key: "calls", label: "No. of calls", icon: PhoneCall, max: 999 },
  { key: "voicemails", label: "Total VM", icon: Voicemail, max: 999 },
  { key: "connected", label: "Total connected", icon: PhoneIncoming, max: 999 },
  { key: "closingToday", label: "Closing for today", icon: Handshake, max: 99 },
  { key: "tomorrowProspects", label: "Tomorrow prospect", icon: CalendarClock, max: 99 },
  { key: "collection", label: "Total collection", icon: Banknote, max: 9_999_999, money: true },
  { key: "pendingPayments", label: "Pending payments", icon: Hourglass, max: 9_999_999, money: true },
];

export const LEAD_FIELDS: ReadonlyArray<FieldDef<LeadGenMetrics>> = [
  { key: "creditsUsed", label: "No. of credits used", icon: CreditCard, max: 999 },
  { key: "linkedinLeads", label: "Leads from LinkedIn", icon: BriefcaseBusiness, max: 999 },
  { key: "recruiterLeads", label: "Leads from Recruiter", icon: Users, max: 999 },
  { key: "closings", label: "No. of closing", icon: Handshake, max: 99 },
  { key: "tomorrowProspects", label: "Tomorrow prospect", icon: CalendarClock, max: 99 },
  // Last, so it sits after the others. The form shows it separately because it can follow LinkedIn + Recruiter.
  { key: "totalGeneration", label: "Total generation", icon: Sigma, max: 1998 },
];

export const EMPTY_CALLING: CallingMetrics = {
  calls: 0,
  voicemails: 0,
  connected: 0,
  closingToday: 0,
  tomorrowProspects: 0,
  collection: 0,
  pendingPayments: 0,
};

export const EMPTY_LEAD: LeadGenMetrics = {
  creditsUsed: 0,
  linkedinLeads: 0,
  recruiterLeads: 0,
  totalGeneration: 0,
  closings: 0,
  tomorrowProspects: 0,
};

/** What Total generation fills in as until someone types a different number. */
export const autoTotalGeneration = (m: Pick<LeadGenMetrics, "linkedinLeads" | "recruiterLeads">) => m.linkedinLeads + m.recruiterLeads;

export type FieldErrors<M> = Partial<Record<keyof M, string>>;

/** Only enforced on submit (`strict`). The numbers aren't cross-checked: people report what they did. */
export function validateCalling(m: CallingMetrics, strict: boolean): FieldErrors<CallingMetrics> {
  const errors: FieldErrors<CallingMetrics> = {};
  if (strict && m.calls === 0) errors.calls = "Enter the number of calls made.";
  return errors;
}

export function validateLead(m: LeadGenMetrics, strict: boolean): FieldErrors<LeadGenMetrics> {
  const errors: FieldErrors<LeadGenMetrics> = {};
  if (strict && m.creditsUsed === 0) errors.creditsUsed = "Enter the number of credits used.";
  return errors;
}

/** Table / roll-up columns, in sheet order. */
export interface ColumnDef {
  id: string;
  label: string;
  /** Compact header for tight tables. */
  short: string;
  money?: boolean;
}

export const COLUMNS: Record<ReportKind, readonly ColumnDef[]> = {
  calling: [
    { id: "calls", label: "No. of calls", short: "Calls" },
    { id: "voicemails", label: "Total VM", short: "VM" },
    { id: "connected", label: "Total connected", short: "Connected" },
    { id: "closingToday", label: "Closing for today", short: "Closing" },
    { id: "tomorrowProspects", label: "Tomorrow prospect", short: "Tomorrow" },
    { id: "collection", label: "Total collection", short: "Collection", money: true },
    { id: "pendingPayments", label: "Pending payments", short: "Pending", money: true },
  ],
  lead_generation: [
    { id: "creditsUsed", label: "No. of credits used", short: "Credits" },
    { id: "linkedinLeads", label: "Leads from LinkedIn", short: "LinkedIn" },
    { id: "recruiterLeads", label: "Leads from Recruiter", short: "Recruiter" },
    { id: "totalGeneration", label: "Total generation", short: "Total" },
    { id: "closings", label: "No. of closing", short: "Closing" },
    { id: "tomorrowProspects", label: "Tomorrow prospect", short: "Tomorrow" },
  ],
};

/** Flat numeric view of a report, including derived columns. */
export function metricValues(report: Report): MetricValues {
  if (report.kind === "calling") {
    const m = report.metrics;
    return { ...m, unanswered: Math.max(0, m.calls - m.voicemails - m.connected) };
  }
  const m = report.metrics;
  // Reports saved before the total could be edited don't store it; they used the sum.
  return { ...m, totalGeneration: m.totalGeneration ?? autoTotalGeneration(m) };
}

export function formatMetric(value: number, money = false): string {
  const n = Math.round(value).toLocaleString("en-US");
  return money ? `${CURRENCY}${n}` : n;
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}
