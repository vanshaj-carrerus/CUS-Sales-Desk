import { CheckCircle2 } from "lucide-react";
import { Avatar, Card, CardHeader, stagger } from "@/components/ui/primitives";
import { formatLong } from "@/lib/dates";
import type { Employee, ISODate } from "@/types/sales";

interface Props {
  date: ISODate;
  expected: readonly Employee[];
  submittedIds: ReadonlySet<string>;
  kindLabel: string;
}

export function SubmissionTracker({ date, expected, submittedIds, kindLabel }: Props) {
  const done = expected.filter((e) => submittedIds.has(e.id)).length;
  const pending = expected.filter((e) => !submittedIds.has(e.id));
  const pct = expected.length === 0 ? 0 : (done / expected.length) * 100;

  return (
    <Card className="h-full">
      <CardHeader title="Today's submissions" description={`${kindLabel} · ${formatLong(date)}`} />
      <div className="px-5 pt-5 pb-5">
        <div className="flex items-baseline gap-2">
          <p className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
            {done} <span className="text-ink-faint">/ {expected.length}</span>
          </p>
          <p className="text-sm text-ink-muted">submitted</p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={expected.length} aria-label="Reports submitted today">
          <div className="reveal-x h-full rounded-full bg-positive transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        {pending.length === 0 ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-positive">
            <CheckCircle2 className="size-4" /> Everyone has submitted.
          </p>
        ) : (
          <>
            <p className="mt-4 mb-2 text-xs font-semibold tracking-wider text-ink-faint uppercase">Still to submit</p>
            <ul className="flex flex-wrap gap-2">
              {pending.map((e, i) => (
                <li key={e.id} className="row-in flex items-center gap-2 rounded-full border border-line py-1 pr-3 pl-1 text-xs text-ink" style={stagger(i)}>
                  <Avatar rep={e} size="sm" />
                  {e.name}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}
