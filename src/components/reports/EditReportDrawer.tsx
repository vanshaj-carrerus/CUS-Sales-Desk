"use client";

import { useState } from "react";
import { Save, Trash2 } from "lucide-react";
import { MetricsEditor } from "@/components/entry/MetricsEditor";
import { Drawer } from "@/components/ui/Drawer";
import { Avatar, Button, DeletedBadge } from "@/components/ui/primitives";
import { useReports } from "@/hooks/useReports";
import { useToast } from "@/hooks/useToast";
import { formatDateTime, formatLong } from "@/lib/dates";
import { KIND_META, validateCalling, validateLead } from "@/lib/reportConfig";
import type { CallingMetrics, LeadGenMetrics, Report } from "@/types/sales";

interface EditReportDrawerProps {
  reportId: string | null;
  onClose: () => void;
}

export function EditReportDrawer({ reportId, onClose }: EditReportDrawerProps) {
  const { reports, getEmployee } = useReports();
  const report = reports.find((r) => r.id === reportId) ?? null;
  const employee = report ? getEmployee(report.employeeId) : undefined;

  return (
    <Drawer
      open={report !== null}
      onClose={onClose}
      title={report ? `Edit ${KIND_META[report.kind].label.toLowerCase()} report` : "Edit report"}
      subtitle={report ? `${employee?.name ?? ""} · ${formatLong(report.date)}` : undefined}
    >
      {report ? <EditBody key={report.id} report={report} onDone={onClose} /> : null}
    </Drawer>
  );
}

function EditBody({ report, onDone }: { report: Report; onDone: () => void }) {
  const { getEmployee, updateReport, deleteReport } = useReports();
  const { notify } = useToast();
  const employee = getEmployee(report.employeeId);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // One draft per kind so the editor stays fully typed.
  const [calling, setCalling] = useState<CallingMetrics | null>(report.kind === "calling" ? report.metrics : null);
  const [lead, setLead] = useState<LeadGenMetrics | null>(report.kind === "lead_generation" ? report.metrics : null);
  const [saving, setSaving] = useState(false);

  const callingErrors = calling ? validateCalling(calling, true) : {};
  const leadErrors = lead ? validateLead(lead, true) : {};
  const invalid = Object.keys(callingErrors).length + Object.keys(leadErrors).length > 0;

  const save = async () => {
    if (invalid) return;
    const next: Report | null =
      report.kind === "calling" && calling
        ? { ...report, metrics: calling }
        : report.kind === "lead_generation" && lead
          ? { ...report, metrics: lead }
          : null;
    if (!next) return;
    setSaving(true);
    try {
      await updateReport(next);
      notify({ tone: "success", title: "Report updated", description: `${employee?.name ?? "Employee"} · ${formatLong(report.date)}` });
      onDone();
    } catch (err) {
      notify({ tone: "error", title: "Couldn't save changes", description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteReport(report.id);
      notify({ tone: "success", title: "Report deleted", description: `${employee?.name ?? "Employee"} · ${formatLong(report.date)}` });
      onDone();
    } catch (err) {
      notify({ tone: "error", title: "Couldn't delete the report", description: err instanceof Error ? err.message : undefined });
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-3">
        {employee ? <Avatar rep={employee} size="lg" /> : null}
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium text-ink">
            {employee?.name}
            {employee?.deleted ? <DeletedBadge /> : null}
          </p>
          <p className="text-xs text-ink-faint">
            Submitted {formatDateTime(report.submittedAt)}
            {report.updatedAt ? ` · edited by ${report.updatedBy} ${formatDateTime(report.updatedAt)}` : ""}
          </p>
        </div>
      </div>

      <div className="mt-6">
        {report.kind === "calling" && calling ? (
          <MetricsEditor kind="calling" value={calling} onChange={setCalling} errors={callingErrors} idPrefix="edit" />
        ) : null}
        {report.kind === "lead_generation" && lead ? (
          <MetricsEditor kind="lead_generation" value={lead} onChange={setLead} errors={leadErrors} idPrefix="edit" />
        ) : null}
      </div>

      <div className="mt-6 flex justify-end gap-2 max-sm:[&>*]:flex-1">
        <Button variant="ghost" onClick={onDone} disabled={saving || deleting}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save} disabled={saving || deleting || invalid}>
          <Save className="size-4" /> {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>

      <div className="mt-8 border-t border-line pt-5">
        {confirmingDelete ? (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-ink">
              Delete this {KIND_META[report.kind].label.toLowerCase()} report for {formatLong(report.date)}? It can&apos;t be undone
              {employee && !employee.deleted ? `, but ${employee.name} can file it again for that day` : ""}.
            </p>
            <div className="flex justify-end gap-2 max-sm:[&>*]:flex-1">
              <Button variant="ghost" onClick={() => setConfirmingDelete(false)} disabled={deleting}>
                Keep it
              </Button>
              <Button variant="danger" className="border border-danger/40" onClick={remove} disabled={deleting}>
                <Trash2 className="size-4" /> {deleting ? "Deleting…" : "Delete report"}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="danger" className="border border-danger/40 max-sm:w-full" onClick={() => setConfirmingDelete(true)} disabled={saving}>
            <Trash2 className="size-4" /> Delete report
          </Button>
        )}
      </div>
    </>
  );
}
