/** A plain table to download as CSV or Excel: what the Reports page builds from its current filters. */
export interface ExportTable {
  /** Worksheet name (Excel limits it to 31 characters and a few symbols; the server cleans it up). */
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  /** Zero-based columns holding money, shown with a $ in Excel. */
  moneyColumns: number[];
  /** Optional last row (totals). */
  totals?: Array<string | number>;
}

/** A cell starting with = + - @ would be read as a formula by spreadsheet apps; a leading apostrophe keeps it text. */
const safeText = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

const csvCell = (value: string | number) => {
  const text = typeof value === "number" ? String(value) : safeText(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV with a byte-order mark, so Excel opens names with accents correctly. */
export function toCsv(table: ExportTable): string {
  const lines = [table.headers, ...table.rows, ...(table.totals ? [table.totals] : [])].map((row) => row.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadCsv = (table: ExportTable, filename: string) =>
  saveBlob(new Blob([toCsv(table)], { type: "text/csv;charset=utf-8" }), filename);

/** Excel files are built by the server (the library that does it already runs there for the Data page). */
export async function downloadXlsx(table: ExportTable, filename: string): Promise<void> {
  const response = await fetch("/api/reports/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(table),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Couldn't build the Excel file.");
  }
  saveBlob(await response.blob(), filename);
}
