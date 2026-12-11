import { z } from "zod";
import { CALLING_FIELDS, LEAD_FIELDS } from "@/lib/reportConfig";
import { COLOR_KEYS, BACKGROUND_TYPES, HEX, LIMITS } from "@/lib/appearance";
import { DATASETS, SCHEDULE_FREQUENCIES } from "@/lib/dataTransfer";
import { todayInAppTimezone } from "./clock";
import type { CallingMetrics, LeadGenMetrics, ReportKind } from "@/types/sales";

// --------------------------------------------------------------------------
// Building blocks
// --------------------------------------------------------------------------

const count = (max: number) => z.number().int("Must be a whole number.").min(0, "Can't be negative.").max(max, `Can't exceed ${max}.`);

/** `YYYY-MM-DD` that is a real calendar day. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD.")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Not a real calendar date.");

export const reportDate = isoDate.refine((s) => s <= todayInAppTimezone(), "Reports can't be filed for a future date.");

const fieldShape = (fields: ReadonlyArray<{ key: string; max: number }>) =>
  Object.fromEntries(fields.map((f) => [f.key, count(f.max)]));

// --------------------------------------------------------------------------
// Metrics (limits come from the same field config the forms use)
// --------------------------------------------------------------------------

// Each number is checked on its own (whole, non-negative, within its limit); they aren't cross-checked against each other.
// Pending payments is optional on the wire (older forms, imports and files don't send it): it then counts as 0.
const callingShape = fieldShape(CALLING_FIELDS);
export const callingMetrics = z
  .strictObject({ ...callingShape, pendingPayments: callingShape.pendingPayments.optional() })
  .transform((m) => ({ ...m, pendingPayments: m.pendingPayments ?? 0 }) as CallingMetrics);

// The total is optional on the wire: anything that doesn't send one gets LinkedIn + Recruiter.
const leadShape = fieldShape(LEAD_FIELDS);
export const leadGenMetrics = z
  .strictObject({ ...leadShape, totalGeneration: leadShape.totalGeneration.optional() })
  .transform((m) => {
    const lead = m as Omit<LeadGenMetrics, "totalGeneration"> & { totalGeneration?: number };
    return { ...lead, totalGeneration: lead.totalGeneration ?? lead.linkedinLeads + lead.recruiterLeads } as LeadGenMetrics;
  });

export const METRICS_BY_KIND = { calling: callingMetrics, lead_generation: leadGenMetrics } as const;

export const reportKind = z.enum(["calling", "lead_generation"]);

// --------------------------------------------------------------------------
// Request bodies and queries
// --------------------------------------------------------------------------

const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(200, "Too long.")
  .refine((p) => p.trim().length > 0, "Password can't be blank.");

const email = z.string().trim().toLowerCase().max(254, "Email is too long.").pipe(z.email("Enter a valid email address."));

export const loginBody = z.strictObject({ email, password: z.string().min(1).max(200) });

export const changePasswordBody = z.strictObject({ currentPassword: z.string().min(1).max(200), newPassword: password });

const inviteToken = z.string().min(20).max(200);

export const acceptInviteBody = z.strictObject({ token: inviteToken, password });
export const verifyCodeBody = z.strictObject({ token: inviteToken, code: z.string().regex(/^\d{6}$/,"Enter the 6-digit code.") });
export const resendCodeBody = z.strictObject({ token: inviteToken });
export const previewInviteQuery = z.strictObject({ token: inviteToken });

export const createReportBody = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("calling"), date: reportDate, employeeId: z.string().optional(), metrics: callingMetrics }),
  z.strictObject({ kind: z.literal("lead_generation"), date: reportDate, employeeId: z.string().optional(), metrics: leadGenMetrics }),
]);

/** Metrics are validated against the stored report's kind in the repository (kind isn't in the body). */
export const updateReportBody = z.strictObject({ metrics: z.record(z.string(), z.unknown()) });

export const listReportsQuery = z.strictObject({
  from: isoDate.optional(),
  to: isoDate.optional(),
  employeeId: z.string().max(100).optional(),
  kind: reportKind.optional(),
});

const personName = z.string().trim().min(1, "Name is required.").max(80, "Name is too long.");
const role = z.enum(["admin", "team-leader", "employee"]);
const floorIds = z.array(z.string().min(1).max(100)).max(200);

export const createUserBody = z.strictObject({
  name: personName,
  email,
  role,
  focus: reportKind.nullable().optional(),
  allFloors: z.boolean().optional(),
  floorIds: floorIds.optional(),
});

export const updateUserBody = z
  .strictObject({
    name: personName.optional(),
    email: email.optional(),
    role: role.optional(),
    focus: reportKind.nullable().optional(),
    status: z.enum(["active", "disabled"]).optional(),
    allFloors: z.boolean().optional(),
    floorIds: floorIds.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, "Nothing to update.");

export const floorBody = z.strictObject({
  name: z.string().trim().min(1, "Floor name is required.").max(60, "Floor name is too long."),
});

// --------------------------------------------------------------------------
// Import / export
// --------------------------------------------------------------------------

const datasetList = z
  .string()
  .max(200)
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
  .pipe(z.array(z.enum(DATASETS)).min(1, "Choose at least one kind of data.").max(DATASETS.length));

export const exportQuery = z.strictObject({ datasets: datasetList, from: isoDate.optional(), to: isoDate.optional() });

export const importQuery = z.strictObject({ dryRun: z.enum(["true", "false"]).optional() });

/** The text fields next to the file in the import upload. */
export const importFields = z.strictObject({ datasets: datasetList, overwrite: z.enum(["true", "false"]).optional() });

export const scheduleBody = z.strictObject({
  enabled: z.boolean(),
  frequency: z.enum(SCHEDULE_FREQUENCIES),
  datasets: z.array(z.enum(DATASETS)).min(1, "Choose at least one kind of data.").max(DATASETS.length),
  reportRange: z.enum(["period", "all"]),
});

export const deleteUserQuery = z.strictObject({ withReports: z.enum(["true", "false"]).optional() });

// --------------------------------------------------------------------------
// Settings
// --------------------------------------------------------------------------

const hex = z.string().regex(HEX, "Use a hex colour like #6366f1.");
const modeColors = z.strictObject(Object.fromEntries(COLOR_KEYS.map((k) => [k, hex.optional()])));
const range = (r: { min: number; max: number }) => z.number().int().min(r.min).max(r.max);

export const settingsBody = z
  .strictObject({
    mode: z.enum(["dark", "light"]),
    colors: z.strictObject({ dark: modeColors, light: modeColors }),
    background: z.strictObject({
      type: z.enum(BACKGROUND_TYPES),
      color: hex,
      imageId: z.uuid().nullable(),
      dim: range(LIMITS.dim),
      blur: range(LIMITS.blur),
    }),
    cardOpacity: range(LIMITS.cardOpacity),
    cardBlur: range(LIMITS.cardBlur),
    sidebarOpacity: range(LIMITS.sidebarOpacity),
    sidebarBlur: range(LIMITS.sidebarBlur),
  })
  .refine((s) => s.background.type !== "image" || s.background.imageId !== null, {
    path: ["background", "imageId"],
    message: "Choose one of your images.",
  });

export type CreateReportBody = z.infer<typeof createReportBody>;

/** Validates metrics for a given kind (used when editing an existing report). */
export function parseMetrics<K extends ReportKind>(kind: K, metrics: unknown) {
  return METRICS_BY_KIND[kind].safeParse(metrics);
}
