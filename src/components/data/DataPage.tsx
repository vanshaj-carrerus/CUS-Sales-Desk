"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Mail, Upload } from "lucide-react";
import { Button, Card, CardHeader, INPUT_CLASS, PageHeader, SegmentedControl, cn } from "@/components/ui/primitives";
import { Select } from "@/components/ui/Select";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/hooks/useToast";
import { DATASETS, DATASET_META, FREQUENCY_META, IMPORT_LIMITS, SCHEDULE_FREQUENCIES, type Dataset, type ExportSchedule, type ImportResult, type ReportRange, type ScheduleFrequency } from "@/lib/dataTransfer";
import { dataApi } from "@/lib/reportsRepository";

const isReport = (d: Dataset) => d === "calling" || d === "lead_generation";
const errorMessage = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Lets the browser save a file it already has in memory. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataPage() {
  const { session } = useSession();
  return (
    <>
      <PageHeader
        title="Data"
        description="Download your floors, people and reports as an Excel workbook, bring a workbook back in, and have a copy emailed to the admins on a schedule."
      />
      <div className="space-y-5">
        <ExportCard />
        <ImportCard />
        <ScheduleCard canEdit={Boolean(session?.allFloors)} />
      </div>
    </>
  );
}

// --------------------------------------------------------------------------
// Choosing what to move
// --------------------------------------------------------------------------

function DatasetPicker({ value, onChange, disabled }: { value: Dataset[]; onChange: (next: Dataset[]) => void; disabled?: boolean }) {
  const all = value.length === DATASETS.length;
  const toggle = (d: Dataset) => onChange(DATASETS.filter((x) => (x === d ? !value.includes(x) : value.includes(x))));
  const selectAll = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = value.length > 0 && !all;
  }, [value.length, all]);

  return (
    <fieldset disabled={disabled} className="space-y-1">
      <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-hover">
        <input ref={selectAll} type="checkbox" checked={all} onChange={() => onChange(all ? [] : [...DATASETS])} className="size-4 accent-accent" />
        <span className="text-sm font-medium text-ink">Everything</span>
      </label>
      <div className="ml-3 border-l border-line pl-3">
        {DATASETS.map((d) => (
          <label key={d} className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-hover">
            <input type="checkbox" checked={value.includes(d)} onChange={() => toggle(d)} className="mt-0.5 size-4 accent-accent" />
            <span className="min-w-0">
              <span className="block text-sm text-ink">{DATASET_META[d].label}</span>
              <span className="block text-xs text-ink-faint">{DATASET_META[d].description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Notice({ tone, children }: { tone: "info" | "warn" | "ok"; children: ReactNode }) {
  const Icon = tone === "ok" ? CheckCircle2 : tone === "warn" ? AlertTriangle : FileSpreadsheet;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        tone === "ok" && "border-positive/30 bg-positive/10 text-ink",
        tone === "warn" && "border-danger/30 bg-danger/10 text-ink",
        tone === "info" && "border-line bg-hover text-ink-muted",
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", tone === "ok" && "text-positive", tone === "warn" && "text-danger")} />
      <span>{children}</span>
    </p>
  );
}

// --------------------------------------------------------------------------
// Export
// --------------------------------------------------------------------------

function ExportCard() {
  const { notify } = useToast();
  const [datasets, setDatasets] = useState<Dataset[]>([...DATASETS]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const hasReports = datasets.some(isReport);
  const badRange = Boolean(from && to && from > to);

  const download = async () => {
    setBusy(true);
    try {
      const { blob, filename } = await dataApi.export(datasets, hasReports ? { from: from || undefined, to: to || undefined } : {});
      saveBlob(blob, filename);
      notify({ tone: "success", title: "Export downloaded", description: filename });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't export", description: errorMessage(err, "Please try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Export" description="One workbook, a sheet for each kind of data you tick. It only holds what you can see on your floors." />
      <div className="space-y-4 p-4 sm:p-5">
        <DatasetPicker value={datasets} onChange={setDatasets} disabled={busy} />
        {hasReports ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">Reports from (optional)</span>
              <input type="date" value={from} max={to || undefined} disabled={busy} onChange={(e) => setFrom(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">Reports until (optional)</span>
              <input type="date" value={to} min={from || undefined} disabled={busy} onChange={(e) => setTo(e.target.value)} className={`${INPUT_CLASS} h-10 py-0`} />
            </label>
          </div>
        ) : null}
        {badRange ? (
          <p role="alert" className="text-sm text-danger">
            The start date is after the end date.
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button variant="primary" className="max-sm:w-full" onClick={download} disabled={busy || datasets.length === 0 || badRange}>
            <Download className="size-4" /> {busy ? "Preparing…" : "Download .xlsx"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

// --------------------------------------------------------------------------
// Import
// --------------------------------------------------------------------------

function ImportCard() {
  const { notify } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([...DATASETS]);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What the last check said, and for which file and options (changing either makes it stale).
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);

  const invalidate = () => {
    setPreview(null);
    setDone(null);
    setError(null);
  };

  const pick = (next: File | null) => {
    if (next && next.size > IMPORT_LIMITS.maxFileBytes) {
      setError(`The file is larger than ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024} MB.`);
      return;
    }
    invalidate();
    setFile(next);
  };

  const run = async (dryRun: boolean) => {
    if (!file) return;
    setBusy(dryRun ? "check" : "import");
    setError(null);
    try {
      const result = await dataApi.importFile(file, datasets, { overwrite, dryRun });
      if (dryRun) {
        setPreview(result);
      } else {
        setPreview(null);
        setDone(result);
        setFile(null);
        if (input.current) input.current.value = "";
        notify({ tone: "success", title: "Import finished", description: summarize(result) });
      }
    } catch (err) {
      setError(errorMessage(err, "Couldn't read the file."));
    } finally {
      setBusy(null);
    }
  };

  const writes = preview ? DATASETS.reduce((n, d) => n + (preview.datasets[d]?.created ?? 0) + (preview.datasets[d]?.updated ?? 0), 0) : 0;
  const shown = preview ?? done;
  const hasReports = datasets.some(isReport);

  return (
    <Card>
      <CardHeader title="Import" description="Use a workbook exported from here: the sheet names and columns need to match. Nothing is changed until you confirm." />
      <div className="space-y-4 p-4 sm:p-5">
        <div>
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            id="import-file"
            disabled={busy !== null}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          <label
            htmlFor="import-file"
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-4 transition hover:bg-hover focus-within:outline-2 focus-within:outline-accent"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
              <FileSpreadsheet className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{file ? file.name : "Choose an .xlsx file"}</span>
              <span className="block text-xs text-ink-faint">
                {file ? `${(file.size / 1024).toFixed(file.size < 10240 ? 1 : 0)} KB · click to choose another` : `Up to ${IMPORT_LIMITS.maxFileBytes / 1024 / 1024} MB and ${IMPORT_LIMITS.maxRows.toLocaleString("en-US")} rows a sheet`}
              </span>
            </span>
          </label>
        </div>

        <div>
          <p className="mb-1 text-xs font-medium text-ink-muted">What to import from the file</p>
          <DatasetPicker
            value={datasets}
            onChange={(next) => {
              invalidate();
              setDatasets(next);
            }}
            disabled={busy !== null}
          />
        </div>

        {hasReports ? (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-hover">
            <input
              type="checkbox"
              checked={overwrite}
              disabled={busy !== null}
              onChange={(e) => {
                invalidate();
                setOverwrite(e.target.checked);
              }}
              className="mt-0.5 size-4 accent-accent"
            />
            <span>
              <span className="block text-sm text-ink">Replace reports that already exist</span>
              <span className="block text-xs text-ink-faint">Off: a report for the same person, kind and day is left as it is. On: its numbers are replaced by the file&apos;s.</span>
            </span>
          </label>
        ) : null}

        <Notice tone="info">
          People are added as <strong>invited</strong>: send them an invitation from the Users page. People who already exist (same email) are never changed.
        </Notice>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        {shown ? <ResultView result={shown} /> : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => run(true)} disabled={!file || datasets.length === 0 || busy !== null}>
            {busy === "check" ? "Checking…" : "Check file"}
          </Button>
          <Button variant="primary" onClick={() => run(false)} disabled={!file || !preview || writes === 0 || busy !== null}>
            <Upload className="size-4" /> {busy === "import" ? "Importing…" : writes > 0 ? `Import ${writes.toLocaleString("en-US")} ${writes === 1 ? "row" : "rows"}` : "Import"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function summarize(result: ImportResult): string {
  const total = (key: "created" | "updated") => DATASETS.reduce((n, d) => n + (result.datasets[d]?.[key] ?? 0), 0);
  const parts = [`${total("created")} added`];
  if (total("updated")) parts.push(`${total("updated")} replaced`);
  if (result.errorCount) parts.push(`${result.errorCount} with problems`);
  return parts.join(", ");
}

function ResultView({ result }: { result: ImportResult }) {
  const listed = DATASETS.filter((d) => result.datasets[d]);
  return (
    <div className="space-y-3" aria-live="polite">
      <Notice tone={result.errorCount ? "warn" : "ok"}>
        {result.dryRun ? "This is what importing the file would do. Nothing has been changed yet." : "Imported."}{" "}
        {result.errorCount ? `${result.errorCount} ${result.errorCount === 1 ? "row has a problem and is" : "rows have a problem and are"} left out.` : null}
      </Notice>
      <ul className="divide-y divide-line/60 rounded-lg border border-line">
        {listed.map((d) => {
          const c = result.datasets[d]!;
          return (
            <li key={d} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
              <span className="font-medium text-ink">{DATASET_META[d].label}</span>
              {c.found ? (
                <span className="text-ink-muted">
                  {c.created.toLocaleString("en-US")} {result.dryRun ? "to add" : "added"}
                  {c.updated ? ` · ${c.updated.toLocaleString("en-US")} ${result.dryRun ? "to replace" : "replaced"}` : ""}
                  {` · ${c.skipped.toLocaleString("en-US")} already there`}
                  {c.failed ? <span className="text-danger"> · {c.failed.toLocaleString("en-US")} with problems</span> : null}
                </span>
              ) : (
                <span className="text-ink-faint">No “{DATASET_META[d].sheet}” sheet in this file</span>
              )}
            </li>
          );
        })}
      </ul>
      {result.errors.length > 0 ? (
        <details className="rounded-lg border border-line px-3 py-2.5 text-sm" open={result.errors.length <= 5}>
          <summary className="cursor-pointer font-medium text-ink">Problems ({result.errorCount.toLocaleString("en-US")})</summary>
          <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1 text-ink-muted">
            {result.errors.map((e, i) => (
              <li key={i}>
                <span className="font-medium text-ink">
                  {DATASET_META[e.dataset].label}
                  {e.row > 0 ? `, row ${e.row}` : ""}:
                </span>{" "}
                {e.message}
              </li>
            ))}
            {result.errorCount > result.errors.length ? <li className="text-ink-faint">…and {result.errorCount - result.errors.length} more.</li> : null}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

// --------------------------------------------------------------------------
// Emailed export
// --------------------------------------------------------------------------

type Draft = Pick<ExportSchedule, "enabled" | "frequency" | "datasets" | "reportRange">;

const toDraft = (s: ExportSchedule): Draft => ({ enabled: s.enabled, frequency: s.frequency, datasets: s.datasets, reportRange: s.reportRange });

function ScheduleCard({ canEdit }: { canEdit: boolean }) {
  const { notify } = useToast();
  const [saved, setSaved] = useState<ExportSchedule | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);

  useEffect(() => {
    let cancelled = false;
    dataApi
      .getSchedule()
      .then((s) => {
        if (cancelled) return;
        setSaved(s);
        setDraft(toDraft(s));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const dirty = useMemo(() => saved && draft && JSON.stringify(toDraft(saved)) !== JSON.stringify(draft), [saved, draft]);
  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = async () => {
    if (!draft) return;
    setBusy("save");
    try {
      const next = await dataApi.saveSchedule(draft);
      setSaved(next);
      setDraft(toDraft(next));
      notify({ tone: "success", title: next.enabled ? "Emailed export is on" : "Emailed export is off" });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't save", description: errorMessage(err, "Please try again.") });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy("test");
    try {
      const to = await dataApi.sendTest();
      notify({ tone: "success", title: "Test email sent", description: to });
    } catch (err) {
      notify({ tone: "error", title: "Couldn't send the test", description: errorMessage(err, "Please try again.") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Emailed export"
        description="The active admins get the workbook as an email attachment on a schedule. Each admin's copy only holds the floors they can see."
      />
      <div className="space-y-4 p-4 sm:p-5">
        {failed ? (
          <Notice tone="warn">Couldn&apos;t load this setting. Reload the page to try again.</Notice>
        ) : !draft || !saved ? (
          <div className="h-24 skeleton rounded-lg" aria-busy />
        ) : (
          <>
            {!canEdit ? <Notice tone="info">Only an admin with access to every floor can change this. {saved.enabled ? "You get a copy of the floors you are on." : "It is currently off."}</Notice> : null}
            <fieldset disabled={!canEdit || busy !== null} className="space-y-4">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-hover">
                <input type="checkbox" checked={draft.enabled} onChange={(e) => update({ enabled: e.target.checked })} className="mt-0.5 size-4 accent-accent" />
                <span>
                  <span className="block text-sm font-medium text-ink">Email the export to admins</span>
                  <span className="block text-xs text-ink-faint">
                    {saved.recipients} {saved.recipients === 1 ? "admin" : "admins"} would get it.
                  </span>
                </span>
              </label>

              <div className={cn("space-y-4", !draft.enabled && "opacity-60")}>
                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-muted">How often</p>
                  <SegmentedControl<ScheduleFrequency>
                    label="How often"
                    value={draft.frequency}
                    options={SCHEDULE_FREQUENCIES.map((f) => ({ value: f, label: FREQUENCY_META[f].label }))}
                    onChange={(frequency) => update({ frequency })}
                  />
                  <p className="mt-1.5 text-xs text-ink-faint">Sent {FREQUENCY_META[draft.frequency].when}.</p>
                </div>

                <div>
                  <p className="mb-1 text-xs font-medium text-ink-muted">What to send</p>
                  <DatasetPicker value={draft.datasets} onChange={(datasets) => update({ datasets })} />
                </div>

                {draft.datasets.some(isReport) ? (
                  <Select
                    label="Reports to include"
                    value={draft.reportRange}
                    onChange={(e) => update({ reportRange: e.target.value as ReportRange })}
                    options={[
                      { value: "period", label: `Just the period: ${FREQUENCY_META[draft.frequency].covers}` },
                      { value: "all", label: "All reports to date" },
                    ]}
                  />
                ) : null}
              </div>
            </fieldset>

            {saved.lastRun ? (
              <p className="text-xs text-ink-faint">
                Last sent {new Date(saved.lastRun.at).toLocaleString()}: {saved.lastRun.sent} delivered{saved.lastRun.failed ? `, ${saved.lastRun.failed} failed` : ""}.
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={test} disabled={busy !== null || dirty === true || draft.datasets.length === 0} title={dirty ? "Save your changes first" : undefined}>
                <Mail className="size-4" /> {busy === "test" ? "Sending…" : "Email me a test"}
              </Button>
              {canEdit ? (
                <Button variant="primary" onClick={save} disabled={busy !== null || !dirty || draft.datasets.length === 0}>
                  {busy === "save" ? "Saving…" : "Save"}
                </Button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
