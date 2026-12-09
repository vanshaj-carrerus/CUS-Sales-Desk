"use client";

import {
  CALLING_FIELDS,
  CURRENCY,
  LEAD_FIELDS,
  autoTotalGeneration,
  type FieldDef,
  type FieldErrors,
} from "@/lib/reportConfig";
import type { CallingMetrics, LeadGenMetrics } from "@/types/sales";
import { MetricField } from "./MetricField";

type MetricsEditorProps =
  | {
      kind: "calling";
      value: CallingMetrics;
      onChange: (next: CallingMetrics) => void;
      errors: FieldErrors<CallingMetrics>;
      idPrefix: string;
    }
  | {
      kind: "lead_generation";
      value: LeadGenMetrics;
      onChange: (next: LeadGenMetrics) => void;
      errors: FieldErrors<LeadGenMetrics>;
      idPrefix: string;
    };

interface GridProps<M extends Record<string, number>> {
  fields: ReadonlyArray<FieldDef<M>>;
  value: M;
  onChange: (next: M) => void;
  errors: FieldErrors<M>;
  idPrefix: string;
}

function FieldGrid<M extends Record<string, number>>({ fields, value, onChange, errors, idPrefix }: GridProps<M>) {
  return (
    <>
      {fields.map((f) => (
        <MetricField
          key={f.key}
          id={`${idPrefix}-${f.key}`}
          label={f.label}
          icon={f.icon}
          max={f.max}
          prefix={f.money ? CURRENCY : undefined}
          value={value[f.key]}
          onChange={(n) => onChange({ ...value, [f.key]: n })}
          error={errors[f.key]}
        />
      ))}
    </>
  );
}

const TOTAL_FIELD = LEAD_FIELDS.find((f) => f.key === "totalGeneration")!;
const LEAD_INPUT_FIELDS = LEAD_FIELDS.filter((f) => f.key !== "totalGeneration");

/**
 * Lead generation inputs. Total generation fills itself in as LinkedIn + Recruiter, and keeps doing so, until
 * someone types a different total (leads from other sources, say). From then on it stays as typed, and a link
 * under the field puts the automatic sum back. Typing a total equal to the sum resumes following it too.
 */
function LeadFields({ value, onChange, errors, idPrefix }: Omit<GridProps<LeadGenMetrics>, "fields">) {
  const auto = autoTotalGeneration(value);
  const overridden = value.totalGeneration !== auto;

  return (
    <>
      <FieldGrid
        fields={LEAD_INPUT_FIELDS}
        value={value}
        onChange={(next) => onChange(overridden ? next : { ...next, totalGeneration: autoTotalGeneration(next) })}
        errors={errors}
        idPrefix={idPrefix}
      />
      <MetricField
        id={`${idPrefix}-total`}
        label={TOTAL_FIELD.label}
        icon={TOTAL_FIELD.icon}
        max={TOTAL_FIELD.max}
        value={value.totalGeneration}
        onChange={(n) => onChange({ ...value, totalGeneration: n })}
        error={errors.totalGeneration}
        note={
          overridden ? (
            <>
              Set by hand.{" "}
              <button type="button" onClick={() => onChange({ ...value, totalGeneration: auto })} className="text-accent underline-offset-2 hover:underline">
                Use LinkedIn + Recruiter ({auto})
              </button>
            </>
          ) : (
            "Adds up LinkedIn + Recruiter automatically. Type a number to override it."
          )
        }
      />
    </>
  );
}

/** The input grid for one report kind. Shared by the employee form and the admin edit drawer. */
export function MetricsEditor(props: MetricsEditorProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {props.kind === "calling" ? (
        <FieldGrid
          fields={CALLING_FIELDS}
          value={props.value}
          onChange={props.onChange}
          errors={props.errors}
          idPrefix={props.idPrefix}
        />
      ) : (
        <LeadFields value={props.value} onChange={props.onChange} errors={props.errors} idPrefix={props.idPrefix} />
      )}
    </div>
  );
}
