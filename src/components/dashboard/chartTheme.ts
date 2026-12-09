import type { Theme } from "@/hooks/useTheme";

/**
 * Chart colours per theme. Series use the first slots of a validated categorical
 * palette (blue, orange, aqua), which stay distinguishable under colour-vision
 * deficiency, and a metric always keeps the same slot across charts.
 */
export type Slot = "blue" | "orange" | "aqua" | "neutral";

export interface ChartColors extends Record<Slot, string> {
  grid: string;
  axis: string;
  cursor: string;
  tooltipBg: string;
  tooltipBorder: string;
  ink: string;
  inkMuted: string;
}

const DARK: ChartColors = {
  blue: "#338ced",
  orange: "#e76624",
  aqua: "#00a888",
  neutral: "#6b7a96",
  grid: "rgba(148,163,184,0.14)",
  axis: "#9aa8c2",
  cursor: "rgba(148,163,184,0.35)",
  tooltipBg: "#1a2540",
  tooltipBorder: "rgba(148,163,184,0.25)",
  ink: "#e8edf7",
  inkMuted: "#9aa8c2",
};

const LIGHT: ChartColors = {
  blue: "#257de0",
  orange: "#f47230",
  aqua: "#00b894",
  neutral: "#94a3b8",
  grid: "rgba(15,23,42,0.08)",
  axis: "#475569",
  cursor: "rgba(15,23,42,0.25)",
  tooltipBg: "#ffffff",
  tooltipBorder: "rgba(15,23,42,0.15)",
  ink: "#0f172a",
  inkMuted: "#475569",
};

export const chartColors = (theme: Theme): ChartColors => (theme === "dark" ? DARK : LIGHT);

/** Which colour slot each metric uses. Only metrics that share a chart need distinct slots. */
export const METRIC_SLOT: Record<string, Slot> = {
  calls: "blue",
  voicemails: "orange",
  connected: "aqua",
  unanswered: "neutral",
  closingToday: "aqua",
  tomorrowProspects: "orange",
  collection: "blue",
  creditsUsed: "blue",
  linkedinLeads: "blue",
  recruiterLeads: "orange",
  totalGeneration: "aqua",
  closings: "aqua",
};

export const metricColor = (colors: ChartColors, metricId: string): string => colors[METRIC_SLOT[metricId] ?? "blue"];
