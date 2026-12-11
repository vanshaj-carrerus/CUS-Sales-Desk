"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Lock, Pencil, Send } from "lucide-react";
import { RollupTable } from "@/components/reports/RollupTable";
import { DatePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  PageHeader,
  SegmentedControl,
  stagger,
} from "@/components/ui/primitives";
import { useReports } from "@/hooks/useReports";
import { useSession, useToday } from "@/hooks/useSession";
import { useToast } from "@/hooks/useToast";
import { formatLong } from "@/lib/dates";
import {
  EMPTY_CALLING,
  EMPTY_LEAD,
  KIND_META,
  validateCalling,
  validateLead,
} from "@/lib/reportConfig";
import { sumReports, toRows } from "@/lib/rollups";
import type { CallingMetrics, Granularity, LeadGenMetrics, NewReportInput, Report, ReportKind } from "@/types/sales";
import { MetricsEditor } from "./MetricsEditor";

const GRANULARITIES: ReadonlyArray<{ value: Granularity; label: string }> = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

export function EntryPage({ kind }: { kind: ReportKind }) {
  const { session } = useSession();
  const today = useToday();
  const { reports, employees, getEmployee, loadStatus } = useReports();

  const myId = session?.userId ?? null;
  const isAdmin = session?.role === "admin";
  // Admins and team leaders can file for anyone they can see; `chosenId` is who they picked (nobody: themselves).
  const canFileForOthers = session ? session.role !== "employee" : false;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const employeeId = canFileForOthers && chosenId && employees.some((e) => e.id === chosenId) ? chosenId : myId;
  const isSelf = employeeId === myId;
  const employee = employeeId ? getEmployee(employeeId) : undefined;

  const [date, setDate] = useState(today);
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [highlightKey, setHighlightKey] = useState<string | null>(null);

  const meta = KIND_META[kind];
  const mine = useMemo(
    () => reports.filter((r) => r.employeeId === employeeId && r.kind === kind),
    [reports, employeeId, kind],
  );
  const existing = mine.find((r) => r.date === date) ?? null;
  // Admins can change any report on any day; everyone else their own reports, also on any day. The server enforces the same rule.
  const canEdit = existing !== null && (isAdmin || isSelf);
  const rows = useMemo(() => toRows(mine, granularity, employees.map((e) => e.id)), [mine, granularity, employees]);
  const whose = isSelf ? "My" : `${employee?.name.split(" ")[0] ?? "Their"}'s`;

  return (
    <>
      <PageHeader title={meta.title} description={meta.description} />

      <Card className="stagger-in mb-4 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
            {employee ? <Avatar rep={employee} size="lg" /> : <span className="size-11 rounded-full bg-hover" />}
            <div className="min-w-0">
              <p className="truncate font-medium text-ink">{employee?.name ?? "Loading…"}</p>
              <p className="truncate text-sm text-ink-muted">{formatLong(date)}</p>
            </div>
          </div>
          {canFileForOthers && employees.length > 1 ? (
            <div className="w-full sm:w-56">
              <Select
                label="Filing for"
                value={employeeId ?? ""}
                onChange={(e) => setChosenId(e.target.value)}
                options={employees.map((e) => ({ value: e.id, label: e.id === myId ? `${e.name} (you)` : e.name }))}
              />
            </div>
          ) : null}
          <div data-tour="report-date" className="w-full sm:w-48">
            <span className="mb-1.5 block text-xs font-medium text-ink-muted">Report date</span>
            <DatePicker label="Report date" value={date} max={today} onChange={(d) => d && setDate(d)} />
          </div>
        </div>
      </Card>

      {employeeId ? (
        // Remounting per date and report resets the form to that report's saved numbers.
        <EntryForm
          key={`${kind}:${employeeId}:${date}:${existing?.id ?? "new"}`}
          kind={kind}
          employeeId={employeeId}
          date={date}
          isToday={date === today}
          isAdmin={isAdmin}
          forName={isSelf ? null : (employee?.name ?? "them")}
          existing={existing}
          canEdit={canEdit}
          onSaved={() => {
            setHighlightKey(date);
            setGranularity("daily");
          }}
        />
      ) : null}

      <div data-tour="my-reports" className="stagger-in mt-6" style={stagger(2)}>
      <Card className="overflow-hidden">
        <CardHeader
          title={`${whose} reports`}
          description={isSelf ? "Weekly and monthly views add up your daily reports automatically." : "Weekly and monthly views add up their daily reports automatically."}
          action={<SegmentedControl label="Report period" value={granularity} options={GRANULARITIES} onChange={setGranularity} className="w-full sm:w-auto" />}
        />
        <div className="mt-4">
          {loadStatus === "loading" ? (
            <div className="space-y-3 p-5" aria-busy>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-9 skeleton rounded-lg" />
              ))}
            </div>
          ) : (
            <RollupTable
              key={`${kind}:${granularity}`}
              kind={kind}
              granularity={granularity}
              rows={rows}
              getEmployee={getEmployee}
              pageSize={10}
              totals={rows.length > 0 ? sumReports(mine) : undefined}
              highlightKey={highlightKey}
              emptyTitle="No reports yet"
              emptyDescription={isSelf ? "Submit your first daily report above and it will show up here." : "Submit their first daily report above and it will show up here."}
            />
          )}
        </div>
      </Card>
      </div>
    </>
  );
}

interface EntryFormProps {
  kind: ReportKind;
  employeeId: string;
  date: string;
  isToday: boolean;
  isAdmin: boolean;
  /** Set when filing for someone else: their name. Null when it's your own report. */
  forName: string | null;
  existing: Report | null;
  canEdit: boolean;
  onSaved: () => void;
}

function EntryForm({ kind, employeeId, date, isToday, isAdmin, forName, existing, canEdit, onSaved }: EntryFormProps) {
  const { submitReport, updateReport } = useReports();
  const { notify } = useToast();
  const meta = KIND_META[kind];

  // Start from the saved numbers when there is a report for this date, otherwise from zero.
  const [calling, setCalling] = useState<CallingMetrics>(existing?.kind === "calling" ? existing.metrics : EMPTY_CALLING);
  const [lead, setLead] = useState<LeadGenMetrics>(existing?.kind === "lead_generation" ? existing.metrics : EMPTY_LEAD);
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const callingErrors = validateCalling(calling, attempted);
  const leadErrors = validateLead(lead, attempted);
  const hasErrors = kind === "calling" ? Object.keys(callingErrors).length > 0 : Object.keys(leadErrors).length > 0;

  const locked = existing !== null && !canEdit;
  const unchanged =
    existing !== null && JSON.stringify(existing.metrics) === JSON.stringify(kind === "calling" ? calling : lead);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locked || submitting) return;
    setAttempted(true);
    const strictErrors = kind === "calling" ? validateCalling(calling, true) : validateLead(lead, true);
    if (Object.keys(strictErrors).length > 0) return;

    setSubmitting(true);
    try {
      if (existing) {
        const next: Report = existing.kind === "calling" ? { ...existing, metrics: calling } : { ...existing, metrics: lead };
        await updateReport(next);
        notify({ tone: "success", title: `${meta.title} updated`, description: formatLong(date) });
      } else {
        const input: NewReportInput = kind === "calling" ? { kind, employeeId, date, metrics: calling } : { kind, employeeId, date, metrics: lead };
        await submitReport(input);
        notify({ tone: "success", title: `${meta.title} submitted`, description: formatLong(date) });
      }
      setAttempted(false);
      onSaved();
    } catch (err) {
      notify({ tone: "error", title: existing ? "Couldn't update the report" : "Couldn't submit report", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div data-tour="today-numbers" className="stagger-in" style={stagger(1)}>
      <Card>
        <CardHeader
          title={isToday ? "Today's numbers" : "Numbers for this date"}
          description={existing ? undefined : "Same columns as the team sheet. Fill in what you did for this date."}
        />
        <div className="space-y-4 p-4 sm:p-5">
          {existing && canEdit ? (
            <div className="fade-in flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-ink">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" />
              <p>
                {forName
                  ? `${forName}'s ${meta.label.toLowerCase()} report is already filed for this date. As an admin you can edit it any time.`
                  : isAdmin && !isToday
                    ? `You filed this ${meta.label.toLowerCase()} report earlier. As an admin you can edit it any time.`
                    : `You've already filed this ${meta.label.toLowerCase()} report. You can edit it any time.`}
              </p>
            </div>
          ) : null}
          {locked ? (
            <div className="fade-in flex items-start gap-2 rounded-xl border border-line-strong bg-hover px-4 py-3 text-sm text-ink">
              <Lock className="mt-0.5 size-4 shrink-0 text-ink-muted" />
              <p>
                {forName
                  ? `${forName}'s ${meta.label.toLowerCase()} report is already filed for this date. Only an admin can change it. See it in the table below.`
                  : `This ${meta.label.toLowerCase()} report can't be edited here. See it in the table below, or ask an admin if something needs correcting.`}
              </p>
            </div>
          ) : null}
          <fieldset disabled={locked || submitting} className="min-w-0 disabled:opacity-60">
            {kind === "calling" ? (
              <MetricsEditor kind="calling" value={calling} onChange={setCalling} errors={callingErrors} idPrefix="entry" />
            ) : (
              <MetricsEditor kind="lead_generation" value={lead} onChange={setLead} errors={leadErrors} idPrefix="entry" />
            )}
          </fieldset>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {attempted && hasErrors ? <p className="text-sm text-danger">Fix the highlighted fields to submit.</p> : null}
            <Button type="submit" variant="primary" disabled={locked || submitting || (existing !== null && unchanged)} className="h-10 px-5 max-sm:w-full">
              {existing ? <Pencil className="size-4" /> : <Send className="size-4" />}
              {submitting ? (existing ? "Saving…" : "Submitting…") : existing ? "Update report" : "Submit report"}
            </Button>
          </div>
        </div>
      </Card>
      </div>
    </form>
  );
}
