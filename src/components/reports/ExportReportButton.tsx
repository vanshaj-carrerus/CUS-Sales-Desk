"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/hooks/useToast";
import { downloadCsv, downloadXlsx, type ExportTable } from "@/lib/exportTable";

interface ExportReportButtonProps {
  /** Builds the table from whatever the page is showing right now (called when a format is picked). */
  build: () => ExportTable;
  /** File name without the extension. */
  filename: string;
  disabled?: boolean;
}

/** An "Export" button that downloads the filtered report view as CSV or Excel. */
export function ExportReportButton({ build, filename, disabled }: ExportReportButtonProps) {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = async (format: "csv" | "xlsx") => {
    setOpen(false);
    setBusy(true);
    try {
      const table = build();
      if (format === "csv") downloadCsv(table, `${filename}.csv`);
      else await downloadXlsx(table, `${filename}.xlsx`);
      notify({ tone: "success", title: "Export ready", description: `${table.rows.length} rows · ${filename}.${format}` });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't export the reports", description: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(false);
    }
  };

  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink transition hover:bg-hover";

  return (
    <div ref={rootRef} className="relative">
      <Button onClick={() => setOpen((o) => !o)} disabled={disabled || busy} aria-haspopup="menu" aria-expanded={open} className="w-full sm:w-auto">
        <Download className="size-4" /> {busy ? "Exporting…" : "Export"} <ChevronDown className="size-3.5 text-ink-faint" aria-hidden />
      </Button>
      {open ? (
        <div role="menu" className="rise-in absolute right-0 z-30 mt-1.5 w-56 rounded-xl border border-line-strong bg-elevated p-1.5 shadow-2xl">
          <button type="button" role="menuitem" className={item} onClick={() => run("xlsx")}>
            <FileSpreadsheet className="size-4 text-accent" /> Excel (.xlsx)
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => run("csv")}>
            <FileText className="size-4 text-accent" /> CSV (.csv)
          </button>
          <p className="px-3 pt-1.5 pb-1 text-[11px] leading-snug text-ink-faint">Exports every row matching the current filters, not just the visible page.</p>
        </div>
      ) : null}
    </div>
  );
}
