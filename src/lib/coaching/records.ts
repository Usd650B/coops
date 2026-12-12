/**
 * Coaching records: a coaching session with the actions agreed in it, where it stands, and how
 * the agent did before and after it. Client-safe, no I/O.
 */

import type {
  CoachingActionStatus,
  CoachingStatus,
} from "@/lib/supabase/database.types";

/** Days on each side of a completed session that its before-and-after compares. */
export const EFFECT_DAYS = 30;
/** Audited calls needed on each side (and focus criteria scored) before a change is shown. */
export const EFFECT_MIN_CALLS = 3;

export const ACTION_STATUS_LABEL: Record<CoachingActionStatus, string> = {
  open: "Open",
  done: "Done",
  cancelled: "Cancelled",
};

export const RECORD_VIEWS = ["open", "completed", "all"] as const;
export type RecordView = (typeof RECORD_VIEWS)[number];
export const RECORD_VIEW_LABEL: Record<RecordView, string> = {
  open: "In progress",
  completed: "Completed",
  all: "All",
};

export function parseRecordView(v: unknown): RecordView {
  return (RECORD_VIEWS as readonly unknown[]).includes(v)
    ? (v as RecordView)
    : "open";
}

export type RecordTone = "review" | "alert" | "pass" | "muted";

export type RecordState = {
  label: string;
  tone: RecordTone;
  /** What the "In progress" list holds: a planned session, or open actions to follow up. */
  open: boolean;
  /** The next date that matters: the session's while it is planned, else the first open action's. */
  due: string | null;
  overdue: boolean;
};

/**
 * Where a coaching record stands on a given day (YYYY-MM-DD, in the organization's time zone).
 * A day is overdue once it has passed, not on the day itself.
 */
export function recordState(input: {
  status: CoachingStatus;
  scheduledFor: string | null;
  actions: { status: CoachingActionStatus; dueOn: string | null }[];
  today: string;
}): RecordState {
  const { status, scheduledFor, today } = input;
  if (status === "cancelled")
    return {
      label: "Cancelled",
      tone: "muted",
      open: false,
      due: null,
      overdue: false,
    };
  if (status === "planned") {
    const overdue = scheduledFor != null && scheduledFor < today;
    return {
      label: overdue ? "Overdue" : "Planned",
      tone: overdue ? "alert" : "review",
      open: true,
      due: scheduledFor,
      overdue,
    };
  }
  const open = input.actions.filter((a) => a.status === "open");
  if (!open.length)
    return {
      label: "Completed",
      tone: "pass",
      open: false,
      due: null,
      overdue: false,
    };
  const due =
    open
      .map((a) => a.dueOn)
      .filter((d): d is string => d != null)
      .sort()[0] ?? null;
  const overdue = due != null && due < today;
  return {
    label: overdue
      ? "Action overdue"
      : `${open.length} action${open.length === 1 ? "" : "s"} open`,
    tone: overdue ? "alert" : "review",
    open: true,
    due,
    overdue,
  };
}

/** Whether a record belongs in a list. */
export function inRecordView(state: RecordState, view: RecordView): boolean {
  if (view === "all") return true;
  if (view === "open") return state.open;
  return !state.open && state.label === "Completed";
}

/** An open action is overdue once its due day has passed. */
export function actionOverdue(
  action: { status: CoachingActionStatus; dueOn: string | null },
  today: string,
): boolean {
  return (
    action.status === "open" && action.dueOn != null && action.dueOn < today
  );
}

/** Sums from `coaching_effect`; numbers may arrive as strings. */
export type EffectSums = {
  before_calls: number | string;
  before_score_sum: number | string;
  before_applicable: number | string;
  before_met: number | string;
  after_calls: number | string;
  after_score_sum: number | string;
  after_applicable: number | string;
  after_met: number | string;
};

/** Whole percentages before and after, and the difference between the two shown figures. */
export type Comparison = { before: number; after: number; change: number };

export type Effect =
  /** The session hasn't been completed, so there is no "after" yet. */
  | { kind: "pending" }
  /** Completed, but too few audited calls on one side to say. */
  | { kind: "too_few"; beforeCalls: number; afterCalls: number }
  | {
      kind: "measured";
      beforeCalls: number;
      afterCalls: number;
      score: Comparison;
      /** How often the session's focus criteria were met, when they were scored often enough. */
      focus: Comparison | null;
      /** What the headline figure measures: the focus criteria when there are some, else the QA score. */
      basis: "focus" | "score";
    };

function compare(before: number, after: number): Comparison {
  const b = Math.round(before);
  const a = Math.round(after);
  return { before: b, after: a, change: a - b };
}

/** How the agent did in the days after a completed session against the days before it. */
export function coachingEffect(
  sums: EffectSums | null | undefined,
  opts: { completed: boolean; hasFocus: boolean },
): Effect {
  if (!opts.completed) return { kind: "pending" };
  const n = (v: number | string | undefined) => Number(v ?? 0) || 0;
  const beforeCalls = n(sums?.before_calls);
  const afterCalls = n(sums?.after_calls);
  if (beforeCalls < EFFECT_MIN_CALLS || afterCalls < EFFECT_MIN_CALLS)
    return { kind: "too_few", beforeCalls, afterCalls };
  const score = compare(
    n(sums?.before_score_sum) / beforeCalls,
    n(sums?.after_score_sum) / afterCalls,
  );
  const ba = n(sums?.before_applicable);
  const aa = n(sums?.after_applicable);
  const focus =
    opts.hasFocus && ba >= EFFECT_MIN_CALLS && aa >= EFFECT_MIN_CALLS
      ? compare(
          (n(sums?.before_met) / ba) * 100,
          (n(sums?.after_met) / aa) * 100,
        )
      : null;
  return {
    kind: "measured",
    beforeCalls,
    afterCalls,
    score,
    focus,
    basis: focus ? "focus" : "score",
  };
}

/** "+8 pts", "−1 pt": a signed change in percentage points. */
export function pointsText(change: number): string {
  const n = Math.abs(change);
  return `${change > 0 ? "+" : "−"}${n} pt${n === 1 ? "" : "s"}`;
}

/** The headline of an effect, for a table cell: a short value and the line under it. */
export function effectSummary(effect: Effect): {
  value: string;
  detail: string | null;
  /** up and down for a change; muted when there is nothing to show yet. */
  tone: "up" | "down" | "flat" | "muted";
  change: number | null;
} {
  if (effect.kind === "pending")
    return {
      value: "After the session",
      detail: null,
      tone: "muted",
      change: null,
    };
  if (effect.kind === "too_few") {
    const before = effect.beforeCalls < EFFECT_MIN_CALLS;
    return {
      value: before ? "Too few calls before" : "Waiting for calls",
      detail: before
        ? `${effect.beforeCalls} audited in the ${EFFECT_DAYS} days before`
        : `${effect.afterCalls} of ${EFFECT_MIN_CALLS} audited calls since`,
      tone: "muted",
      change: null,
    };
  }
  const c = effect.basis === "focus" ? effect.focus! : effect.score;
  const what = effect.basis === "focus" ? "Focus criteria met" : "QA score";
  return {
    value: c.change === 0 ? "No change" : pointsText(c.change),
    detail: `${what} ${c.before}% → ${c.after}%`,
    tone: c.change > 0 ? "up" : c.change < 0 ? "down" : "flat",
    change: c.change,
  };
}
