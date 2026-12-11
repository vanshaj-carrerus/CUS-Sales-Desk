import type { ISODate, ISODateTime } from "@/types/sales";

/**
 * Import / export of the app's data as an Excel workbook. Shared by the server (which builds and reads the
 * workbook) and the Data screen (which only needs the names and the shapes of the answers).
 */

export const DATASETS = ["floors", "employees", "calling", "lead_generation"] as const;
export type Dataset = (typeof DATASETS)[number];

export const DATASET_META: Record<Dataset, { label: string; description: string; sheet: string }> = {
  floors: { label: "Floors", description: "Your offices", sheet: "Floors" },
  employees: { label: "Employees", description: "Admins, team leaders and employees, with their floors", sheet: "Employees" },
  calling: { label: "Calling reports", description: "Daily calling reports", sheet: "Calling reports" },
  lead_generation: { label: "Lead generation reports", description: "Daily lead generation reports", sheet: "Lead generation reports" },
};

export const isDataset = (value: string): value is Dataset => (DATASETS as readonly string[]).includes(value);

/** The sheets people usually want, in the order they appear. */
export const ALL_DATASETS: readonly Dataset[] = DATASETS;

/** `.xlsx` is all the import accepts; the server also checks what is inside, not just the name. */
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const IMPORT_LIMITS = {
  /** Bytes. Also under the 4.5 MB request cap of common serverless hosts. */
  maxFileBytes: 4 * 1024 * 1024,
  /** Data rows per sheet. */
  maxRows: 20_000,
} as const;

// --------------------------------------------------------------------------
// Import
// --------------------------------------------------------------------------

export interface ImportCounts {
  /** Rows that become new records. */
  created: number;
  /** Existing reports replaced (only when "overwrite" is on). */
  updated: number;
  /** Rows left alone because the record already exists. */
  skipped: number;
  /** Rows with a problem; they are not imported. */
  failed: number;
}

export interface ImportRowError {
  dataset: Dataset;
  /** Row number in the sheet, as Excel shows it. 0 for a problem with the whole sheet. */
  row: number;
  message: string;
}

export interface ImportResult {
  /** True when nothing was written: this is what an import *would* do. */
  dryRun: boolean;
  /** Only the sheets that were asked for. `found: false` means the file has no such sheet. */
  datasets: Partial<Record<Dataset, ImportCounts & { found: boolean }>>;
  /** The first problems, in file order. `errorCount` says how many there are in all. */
  errors: ImportRowError[];
  errorCount: number;
}

// --------------------------------------------------------------------------
// Emailed exports
// --------------------------------------------------------------------------

export const SCHEDULE_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type ScheduleFrequency = (typeof SCHEDULE_FREQUENCIES)[number];

export const FREQUENCY_META: Record<ScheduleFrequency, { label: string; when: string; covers: string }> = {
  daily: { label: "Every day", when: "every morning", covers: "yesterday's reports" },
  weekly: { label: "Every week", when: "every Monday morning", covers: "last week's reports (Monday to Sunday)" },
  monthly: { label: "Every month", when: "on the 1st of each month", covers: "last month's reports" },
};

export type ReportRange = "period" | "all";

export interface ExportSchedule {
  enabled: boolean;
  frequency: ScheduleFrequency;
  datasets: Dataset[];
  /** `period`: the reports of the period that just ended · `all`: every report there is. */
  reportRange: ReportRange;
  /** The last automatic send. */
  lastRun: {
    at: ISODateTime;
    /** Admins the workbook reached / couldn't be sent to. */
    sent: number;
    failed: number;
  } | null;
  /** Who will get it next time: the active admins (as names, so nobody's address is shown to the screen). */
  recipients: number;
}

export interface ExportRange {
  from: ISODate | null;
  to: ISODate | null;
}
