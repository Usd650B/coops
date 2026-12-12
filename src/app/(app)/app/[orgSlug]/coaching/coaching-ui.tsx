import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  ACTION_STATUS_LABEL,
  EFFECT_DAYS,
  EFFECT_MIN_CALLS,
  actionOverdue,
  effectSummary,
  pointsText,
  type Effect,
  type RecordTone,
} from "@/lib/coaching/records";
import type { CoachingActionStatus } from "@/lib/supabase/database.types";
import { ActionControls } from "./coaching-forms";

const TONE_CLASS: Record<RecordTone, string> = {
  review: "bg-review-soft text-review",
  alert: "bg-alert-soft text-alert",
  pass: "bg-pass-soft text-pass",
  muted: "bg-muted text-muted-foreground",
};

export function StateBadge({
  label,
  tone,
}: {
  label: string;
  tone: RecordTone;
}) {
  return <Badge className={TONE_CLASS[tone]}>{label}</Badge>;
}

/** "14 Dec 2026" for a calendar day (YYYY-MM-DD). */
export function dayText(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export type ActionItem = {
  id: string;
  title: string;
  status: CoachingActionStatus;
  dueOn: string | null;
  area: string | null;
  feedback: string | null;
  assignedBy: string | null;
  completedAt: string | null;
};

/** Improvement actions, open ones first; coaches get the controls to close or reopen them. */
export function ActionList({
  actions,
  today,
  coach,
  empty,
}: {
  actions: ActionItem[];
  today: string;
  coach: boolean;
  empty: string;
}) {
  if (!actions.length)
    return (
      <p className="text-muted-foreground px-4 py-3 text-sm sm:px-5">{empty}</p>
    );
  const order = { open: 0, done: 1, cancelled: 2 } as const;
  const sorted = [...actions].sort(
    (a, b) =>
      order[a.status] - order[b.status] ||
      (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"),
  );
  return (
    <ul className="divide-y">
      {sorted.map((a) => {
        const overdue = actionOverdue(a, today);
        return (
          <li key={a.id} className="grid gap-2 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="grid min-w-0 gap-0.5">
                <p
                  className={cn(
                    "text-sm font-medium",
                    a.status === "cancelled" &&
                      "text-muted-foreground line-through",
                  )}
                >
                  {a.title}
                </p>
                <p className="text-muted-foreground text-xs">
                  {[
                    a.area ?? "General",
                    a.status === "done" && a.completedAt
                      ? `done ${dayText(a.completedAt.slice(0, 10))}`
                      : a.dueOn
                        ? `due ${dayText(a.dueOn)}`
                        : "no due date",
                    a.assignedBy ? `assigned by ${a.assignedBy}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StateBadge
                  label={overdue ? "Overdue" : ACTION_STATUS_LABEL[a.status]}
                  tone={
                    overdue
                      ? "alert"
                      : a.status === "open"
                        ? "review"
                        : a.status === "done"
                          ? "pass"
                          : "muted"
                  }
                />
                {coach && <ActionControls actionId={a.id} status={a.status} />}
              </div>
            </div>
            {a.feedback && (
              <p className="bg-muted/50 rounded-md px-3 py-2 text-sm whitespace-pre-wrap">
                {a.feedback}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The improvement figure for a table cell. */
export function EffectCell({ effect }: { effect: Effect }) {
  const s = effectSummary(effect);
  const Icon =
    s.tone === "up" ? ArrowUpRight : s.tone === "down" ? ArrowDownRight : null;
  return (
    <span className="grid gap-0.5">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 text-sm whitespace-nowrap tabular-nums",
          s.tone === "up" && "text-pass font-medium",
          s.tone === "down" && "text-alert font-medium",
          s.tone === "muted" && "text-muted-foreground",
        )}
      >
        {Icon && <Icon className="size-3.5" aria-hidden="true" />}
        {s.tone === "up" && <span className="sr-only">Up </span>}
        {s.tone === "down" && <span className="sr-only">Down </span>}
        {s.value}
      </span>
      {s.detail && (
        <span className="text-muted-foreground text-xs">{s.detail}</span>
      )}
    </span>
  );
}

/** Before and after, in full, for the session page. */
export function EffectDetail({
  effect,
  hasFocus,
}: {
  effect: Effect;
  hasFocus: boolean;
}) {
  if (effect.kind === "pending")
    return (
      <p className="text-muted-foreground text-sm">
        Once the session is completed, this compares the agent&apos;s audited
        calls in the {EFFECT_DAYS} days after it with the {EFFECT_DAYS} days
        before.
      </p>
    );
  if (effect.kind === "too_few")
    return (
      <p className="text-muted-foreground text-sm">
        Not enough audited calls to compare yet: {effect.beforeCalls} in the{" "}
        {EFFECT_DAYS} days before the session and {effect.afterCalls} since.
        Each side needs at least {EFFECT_MIN_CALLS}.
      </p>
    );
  const rows = [
    effect.focus && { label: "Focus criteria met", c: effect.focus },
    { label: "Average QA score", c: effect.score },
  ].filter(
    (r): r is { label: string; c: NonNullable<typeof effect.focus> } => !!r,
  );
  return (
    <div className="grid gap-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        {rows.map(({ label, c }) => (
          <div key={label} className="rounded-md border px-3 py-2.5">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="text-lg font-semibold">
                {c.before}% → {c.after}%
              </span>
              <span
                className={cn(
                  "text-sm font-medium",
                  c.change > 0 && "text-pass",
                  c.change < 0 && "text-alert",
                  c.change === 0 && "text-muted-foreground",
                )}
              >
                {c.change === 0 ? "No change" : pointsText(c.change)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-xs">
        {effect.beforeCalls} audited calls in the {EFFECT_DAYS} days before the
        session, {effect.afterCalls} in the {EFFECT_DAYS} days after.
        {hasFocus &&
          !effect.focus &&
          " The focus criteria weren't scored often enough to compare on their own."}
      </p>
    </div>
  );
}
