/**
 * The AI Evaluations list's views, filters, sorting and paging as they appear in the URL, and the
 * words for an evaluation's state. Pure functions, so the page, its filters and tests agree.
 */
import type { EvaluationState } from "@/lib/supabase/database.types";
import { isPeriodKey, type PeriodKey } from "@/lib/analytics/period";

/**
 * What the list shows: the tabs, plus narrower views opened from the figures above them
 * (approved and adjusted sit under Reviewed, not reviewed under All).
 */
export const EVALUATION_VIEWS = [
  "current",
  "needs_review",
  "disputed",
  "reviewed",
  "earlier",
  "approved",
  "adjusted",
  "ai",
] as const;
export type EvaluationView = (typeof EVALUATION_VIEWS)[number];

export const EVALUATION_TABS: { key: EvaluationView; label: string }[] = [
  { key: "current", label: "All" },
  { key: "needs_review", label: "AI unsure" },
  { key: "disputed", label: "Disputed" },
  { key: "reviewed", label: "Reviewed" },
  { key: "earlier", label: "Earlier versions" },
];

/** The tab each view belongs to. */
export const VIEW_TAB: Record<EvaluationView, EvaluationView> = {
  current: "current",
  needs_review: "needs_review",
  disputed: "disputed",
  reviewed: "reviewed",
  earlier: "earlier",
  approved: "reviewed",
  adjusted: "reviewed",
  ai: "current",
};

/** The narrower views, shown as a chip that goes back to their tab. */
export const NARROW_VIEWS: Partial<Record<EvaluationView, string>> = {
  approved: "Approved without changes",
  adjusted: "Changed by a reviewer",
  ai: "Not reviewed",
};

export const RESULT_OPTIONS = [
  { value: "passed", label: "Passed" },
  { value: "failed", label: "Failed" },
  { value: "critical", label: "Critical failure" },
] as const;
export type EvaluationResult = (typeof RESULT_OPTIONS)[number]["value"];

export const EVALUATION_SORTS = ["date", "score", "agent"] as const;
export type EvaluationSort = (typeof EVALUATION_SORTS)[number];
export type SortDir = "asc" | "desc";

/** The first click on a column: newest, lowest score (failures first), A to Z. */
export const DEFAULT_DIR: Record<EvaluationSort, SortDir> = {
  date: "desc",
  score: "asc",
  agent: "asc",
};

export const MAX_PAGE = 10_000;

export type EvaluationListParams = {
  view: EvaluationView;
  result: EvaluationResult | null;
  agent: string | null;
  scorecard: string | null;
  q: string;
  sort: EvaluationSort;
  dir: SortDir;
  page: number;
  /** The reporting period from the link (?p=), kept on every link; null uses the saved one. */
  period: PeriodKey | null;
};

type Raw = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function oneOf<T extends string>(
  v: string | undefined,
  options: readonly T[],
): T | null {
  return v && (options as readonly string[]).includes(v) ? (v as T) : null;
}

export function parseEvaluationListParams(raw: Raw): EvaluationListParams {
  const uuidOrNull = (v: string | undefined) =>
    v && UUID.test(v) ? v.toLowerCase() : null;
  const sort =
    oneOf(first(raw.sort), EVALUATION_SORTS) ?? ("date" as EvaluationSort);
  const dirRaw = first(raw.dir);
  const pageNum = Number.parseInt(first(raw.page) ?? "1", 10);
  const period = first(raw.p);
  return {
    view: oneOf(first(raw.view), EVALUATION_VIEWS) ?? "current",
    result: oneOf(
      first(raw.result),
      RESULT_OPTIONS.map((o) => o.value),
    ),
    agent: uuidOrNull(first(raw.agent)),
    scorecard: uuidOrNull(first(raw.scorecard)),
    q: (first(raw.q) ?? "").trim().slice(0, 100),
    sort,
    dir: dirRaw === "asc" || dirRaw === "desc" ? dirRaw : DEFAULT_DIR[sort],
    page:
      Number.isFinite(pageNum) && pageNum >= 1
        ? Math.min(pageNum, MAX_PAGE)
        : 1,
    period: isPeriodKey(period) ? period : null,
  };
}

/** Whether search or a filter narrows the list (not the view, sort, page or period). */
export function hasFilters(p: EvaluationListParams): boolean {
  return Boolean(p.q || p.result || p.agent || p.scorecard);
}

/**
 * The query string for a view of the list, without the leading "?". Defaults are left out; a
 * change of view, filter or search goes back to the first page unless it names one.
 */
export function evaluationListQuery(
  p: EvaluationListParams,
  change: Partial<EvaluationListParams> = {},
): string {
  const next: EvaluationListParams = { ...p, ...change };
  if (!("page" in change) && Object.keys(change).length > 0) next.page = 1;
  const out = new URLSearchParams();
  if (next.period) out.set("p", next.period);
  if (next.view !== "current") out.set("view", next.view);
  if (next.q) out.set("q", next.q);
  if (next.result) out.set("result", next.result);
  if (next.agent) out.set("agent", next.agent);
  if (next.scorecard) out.set("scorecard", next.scorecard);
  if (next.sort !== "date") out.set("sort", next.sort);
  if (next.dir !== DEFAULT_DIR[next.sort]) out.set("dir", next.dir);
  if (next.page > 1) out.set("page", String(next.page));
  return out.toString();
}

/** The link a column header points to: the same column flips direction, another starts fresh. */
export function sortChange(
  p: EvaluationListParams,
  sort: EvaluationSort,
): Partial<EvaluationListParams> {
  const dir: SortDir =
    p.sort === sort ? (p.dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[sort];
  return { sort, dir, page: 1 };
}

export type StateTone = "neutral" | "review" | "alert" | "pass" | "muted";

/** How an evaluation's state reads in the list. */
export function stateInfo(row: {
  state: EvaluationState;
  changes: number;
  unsure: number;
  open_disputes: number;
}): { label: string; detail: string | null; tone: StateTone } {
  const n = (count: number, one: string, many = `${one}s`) =>
    `${count} ${count === 1 ? one : many}`;
  switch (row.state) {
    case "approved":
      return {
        label: "Approved",
        detail: "Reviewed without changes",
        tone: "pass",
      };
    case "adjusted":
      return {
        label: "Adjusted",
        detail: `${n(row.changes, "criterion", "criteria")} changed by the reviewer`,
        tone: "neutral",
      };
    case "disputed":
      return {
        label: "Disputed",
        detail: `${n(Math.max(row.open_disputes, 1), "open dispute")}`,
        tone: "alert",
      };
    case "needs_review":
      return {
        label: "AI unsure",
        detail:
          row.unsure > 0
            ? `${n(row.unsure, "criterion", "criteria")} to check`
            : "Waiting for a reviewer",
        tone: "review",
      };
    case "superseded":
      return {
        label: "Superseded",
        detail: "Replaced by a later audit",
        tone: "muted",
      };
    case "not_applied":
      return {
        label: "Not applied",
        detail: "The reviewer's result was kept",
        tone: "muted",
      };
    default:
      return { label: "AI result", detail: "Not reviewed", tone: "neutral" };
  }
}

/** "claude-sonnet-4-5-20250929" → "claude-sonnet-4-5": the model without its release date. */
export function modelName(model: string | null): string | null {
  if (!model) return null;
  return model.replace(/-\d{8}$/, "");
}
