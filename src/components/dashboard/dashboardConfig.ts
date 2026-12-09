import {
  Banknote,
  CalendarClock,
  CreditCard,
  Gauge,
  Handshake,
  BriefcaseBusiness,
  PhoneCall,
  PhoneIncoming,
  Sigma,
  Voicemail,
  type LucideIcon,
} from "lucide-react";
import { ratio, val } from "@/lib/analytics";
import { CURRENCY, formatMetric } from "@/lib/reportConfig";
import type { MetricValues, ReportKind } from "@/types/sales";

/** One KPI card. `metric` is the number that drives the delta and the sparkline. */
export interface KpiSpec {
  label: string;
  icon: LucideIcon;
  metric: (v: MetricValues) => number;
  format: (v: MetricValues) => string;
  detail: (v: MetricValues) => string;
  /** `points` for rates (difference), `percent` for counts (relative change). */
  delta: "percent" | "points";
  /** Metric id whose colour the sparkline uses. */
  colorId: string;
}

const pct = (n: number, digits = 1) => `${n.toFixed(digits)}%`;

export const KPI_SPECS: Record<ReportKind, readonly KpiSpec[]> = {
  calling: [
    {
      label: "Total calls",
      icon: PhoneCall,
      metric: (v) => val(v, "calls"),
      format: (v) => formatMetric(val(v, "calls")),
      detail: (v) => `${val(v, "reports")} reports submitted`,
      delta: "percent",
      colorId: "calls",
    },
    {
      label: "Connect rate",
      icon: PhoneIncoming,
      metric: (v) => ratio(val(v, "connected"), val(v, "calls")),
      format: (v) => pct(ratio(val(v, "connected"), val(v, "calls"))),
      detail: (v) => `${formatMetric(val(v, "connected"))} connected calls`,
      delta: "points",
      colorId: "connected",
    },
    {
      label: "Voicemails",
      icon: Voicemail,
      metric: (v) => val(v, "voicemails"),
      format: (v) => formatMetric(val(v, "voicemails")),
      detail: (v) => `${pct(ratio(val(v, "voicemails"), val(v, "calls")), 0)} of all calls`,
      delta: "percent",
      colorId: "voicemails",
    },
    {
      label: "Closings",
      icon: Handshake,
      metric: (v) => val(v, "closingToday"),
      format: (v) => formatMetric(val(v, "closingToday")),
      detail: (v) => `${pct(ratio(val(v, "closingToday"), val(v, "connected")))} of connected calls`,
      delta: "percent",
      colorId: "closingToday",
    },
    {
      label: "Total collection",
      icon: Banknote,
      metric: (v) => val(v, "collection"),
      format: (v) => formatMetric(val(v, "collection"), true),
      detail: (v) =>
        `${CURRENCY}${Math.round(val(v, "reports") === 0 ? 0 : val(v, "collection") / val(v, "reports")).toLocaleString("en-US")} per report`,
      delta: "percent",
      colorId: "collection",
    },
    {
      label: "Tomorrow prospects",
      icon: CalendarClock,
      metric: (v) => val(v, "tomorrowProspects"),
      format: (v) => formatMetric(val(v, "tomorrowProspects")),
      detail: () => "queued for the next working day",
      delta: "percent",
      colorId: "tomorrowProspects",
    },
  ],
  lead_generation: [
    {
      label: "Credits used",
      icon: CreditCard,
      metric: (v) => val(v, "creditsUsed"),
      format: (v) => formatMetric(val(v, "creditsUsed")),
      detail: (v) => `${val(v, "reports")} reports submitted`,
      delta: "percent",
      colorId: "creditsUsed",
    },
    {
      label: "Leads generated",
      icon: Sigma,
      metric: (v) => val(v, "totalGeneration"),
      format: (v) => formatMetric(val(v, "totalGeneration")),
      detail: (v) => `${val(v, "linkedinLeads")} LinkedIn · ${val(v, "recruiterLeads")} Recruiter`,
      delta: "percent",
      colorId: "totalGeneration",
    },
    {
      label: "Leads per 100 credits",
      icon: Gauge,
      metric: (v) => ratio(val(v, "totalGeneration"), val(v, "creditsUsed")),
      format: (v) => ratio(val(v, "totalGeneration"), val(v, "creditsUsed")).toFixed(1),
      detail: (v) => `${val(v, "totalGeneration")} leads from ${formatMetric(val(v, "creditsUsed"))} credits`,
      delta: "percent",
      colorId: "creditsUsed",
    },
    {
      label: "Closings",
      icon: Handshake,
      metric: (v) => val(v, "closings"),
      format: (v) => formatMetric(val(v, "closings")),
      detail: (v) => `${pct(ratio(val(v, "closings"), val(v, "totalGeneration")))} of leads generated`,
      delta: "percent",
      colorId: "closings",
    },
    {
      label: "LinkedIn leads",
      icon: BriefcaseBusiness,
      metric: (v) => val(v, "linkedinLeads"),
      format: (v) => formatMetric(val(v, "linkedinLeads")),
      detail: (v) => `${pct(ratio(val(v, "linkedinLeads"), val(v, "totalGeneration")), 0)} of all leads`,
      delta: "percent",
      colorId: "linkedinLeads",
    },
    {
      label: "Tomorrow prospects",
      icon: CalendarClock,
      metric: (v) => val(v, "tomorrowProspects"),
      format: (v) => formatMetric(val(v, "tomorrowProspects")),
      detail: () => "queued for the next working day",
      delta: "percent",
      colorId: "tomorrowProspects",
    },
  ],
};

export interface SeriesDef {
  id: string;
  name: string;
}

export interface TrendMode {
  id: string;
  label: string;
  series: readonly SeriesDef[];
  money?: boolean;
}

export const TREND_MODES: Record<ReportKind, readonly TrendMode[]> = {
  calling: [
    {
      id: "outcomes",
      label: "Calls & outcomes",
      series: [
        { id: "calls", name: "Calls" },
        { id: "voicemails", name: "Voicemails" },
        { id: "connected", name: "Connected" },
      ],
    },
    {
      id: "closings",
      label: "Closings & prospects",
      series: [
        { id: "closingToday", name: "Closings" },
        { id: "tomorrowProspects", name: "Tomorrow prospects" },
      ],
    },
    { id: "collection", label: "Collection", series: [{ id: "collection", name: "Collection" }], money: true },
  ],
  lead_generation: [
    {
      id: "sources",
      label: "Leads by source",
      series: [
        { id: "linkedinLeads", name: "LinkedIn" },
        { id: "recruiterLeads", name: "Recruiter" },
      ],
    },
    { id: "credits", label: "Credits used", series: [{ id: "creditsUsed", name: "Credits used" }] },
    {
      id: "closings",
      label: "Closings & prospects",
      series: [
        { id: "closings", name: "Closings" },
        { id: "tomorrowProspects", name: "Tomorrow prospects" },
      ],
    },
  ],
};

export const COMPARISON: Record<ReportKind, { description: string; series: readonly SeriesDef[]; stacked: boolean }> = {
  calling: {
    description: "Calls and connected calls per sales person.",
    series: [
      { id: "calls", name: "Calls" },
      { id: "connected", name: "Connected" },
    ],
    stacked: false,
  },
  lead_generation: {
    description: "Leads per sales person, split by source.",
    series: [
      { id: "linkedinLeads", name: "LinkedIn" },
      { id: "recruiterLeads", name: "Recruiter" },
    ],
    stacked: true,
  },
};

export const BREAKDOWN: Record<ReportKind, { title: string; description: string; totalId: string; parts: readonly SeriesDef[] }> = {
  calling: {
    title: "Call outcomes",
    description: "What happened to every call in the period.",
    totalId: "calls",
    parts: [
      { id: "connected", name: "Connected" },
      { id: "voicemails", name: "Voicemail" },
      { id: "unanswered", name: "No answer / other" },
    ],
  },
  lead_generation: {
    title: "Lead sources",
    description: "Where the leads came from.",
    totalId: "totalGeneration",
    parts: [
      { id: "linkedinLeads", name: "LinkedIn" },
      { id: "recruiterLeads", name: "Recruiter" },
    ],
  },
};

/** Leaderboard ordering, most important metric first. */
export const LEADERBOARD_SORT: Record<ReportKind, readonly string[]> = {
  calling: ["closingToday", "connected", "calls"],
  lead_generation: ["closings", "totalGeneration", "creditsUsed"],
};
