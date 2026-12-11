/**
 * The All calls table's filters, sorting and paging as they appear in the URL. Pure functions
 * so the page, the filter bar, saved views and tests all read and write the same parameters.
 */

export const CALL_LISTS = ["audited", "waiting"] as const;
export type CallList = (typeof CALL_LISTS)[number];

type Option = { value: string; label: string };

/** Each list has its own status filter: results for audited calls, progress for the rest. */
export const STATUS_OPTIONS: Record<CallList, readonly Option[]> = {
  audited: [
    { value: "passed", label: "Passed" },
    { value: "failed", label: "Failed" },
    { value: "critical", label: "Critical failure" },
    { value: "needs_review", label: "Needs review" },
    { value: "reviewed", label: "Checked by a reviewer" },
  ],
  waiting: [
    { value: "ready", label: "Ready to audit" },
    { value: "preparing", label: "Preparing" },
    { value: "scoring", label: "Scoring" },
    { value: "error", label: "Failed" },
    { value: "not_audited", label: "Not audited" },
  ],
};

export const COMPLIANCE_OPTIONS: readonly Option[] = [
  { value: "breach", label: "Breach" },
  { value: "review", label: "Waiting for review" },
  { value: "passed", label: "Passed" },
  { value: "unchecked", label: "No rules checked" },
];

/** How the customer's issue ended, as the AI judged it (audited calls). */
export const RESOLUTION_OPTIONS: readonly Option[] = [
  { value: "resolved", label: "Resolved" },
  { value: "partial", label: "Partly resolved" },
  { value: "unresolved", label: "Not resolved" },
  { value: "not_resolved", label: "Not fully resolved" },
  { value: "unclear", label: "Resolution unclear" },
];

/** Base language codes; English also matches regional variants such as en_us. */
export const LANGUAGE_OPTIONS: readonly Option[] = [
  { value: "sw", label: "Swahili" },
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "ar", label: "Arabic" },
];

export const CALL_SORTS = ["date", "duration", "score", "agent"] as const;
export type CallSort = (typeof CALL_SORTS)[number];
export type SortDir = "asc" | "desc";

/** The first click on a column: newest, longest, lowest score (failures first), A to Z. */
export const DEFAULT_DIR: Record<CallSort, SortDir> = {
  date: "desc",
  duration: "desc",
  score: "asc",
  agent: "asc",
};

export const MAX_PAGE = 10_000;

export type CallListParams = {
  list: CallList;
  q: string;
  /** Local calendar days, YYYY-MM-DD, in the organization's time zone. */
  from: string | null;
  to: string | null;
  agent: string | null;
  department: string | null;
  /** The agent's current team. */
  team: string | null;
  status: string | null;
  language: string | null;
  compliance: string | null;
  /** Drill-downs from the dashboard, audited calls only: a criterion missed (not met or partly
   * met), a compliance rule failed, and how the customer's issue ended. */
  missed: string | null;
  rule: string | null;
  resolution: string | null;
  sort: CallSort;
  dir: SortDir;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Scorecard criterion and compliance rule keys. */
const KEY = /^[a-z0-9][a-z0-9_]{0,63}$/;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function oneOf(v: string | undefined, options: readonly Option[]) {
  return v && options.some((o) => o.value === v) ? v : null;
}

/** A real calendar day as YYYY-MM-DD, or null. */
export function validDay(v: string | undefined | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y = 0, m = 0, d = 0] = v.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d &&
    y >= 2000 &&
    y <= 2100
    ? v
    : null;
}

/** Reads the URL. Anything unknown or malformed falls back to the default. */
export function parseCallListParams(raw: Raw): CallListParams {
  let status = first(raw.status);
  let list: CallList = first(raw.list) === "waiting" ? "waiting" : "audited";
  // Older links used ?status=waiting for the second tab.
  if (!raw.list && status === "waiting") {
    list = "waiting";
    status = undefined;
  }
  let from = validDay(first(raw.from));
  let to = validDay(first(raw.to));
  if (from && to && from > to) [from, to] = [to, from];
  const uuidOrNull = (v: string | undefined) =>
    v && UUID.test(v) ? v.toLowerCase() : null;
  const sortRaw = first(raw.sort);
  let sort: CallSort = CALL_SORTS.includes(sortRaw as CallSort)
    ? (sortRaw as CallSort)
    : "date";
  // Calls waiting for their audit have no score to sort by.
  if (list === "waiting" && sort === "score") sort = "date";
  const dirRaw = first(raw.dir);
  const dir: SortDir =
    dirRaw === "asc" || dirRaw === "desc" ? dirRaw : DEFAULT_DIR[sort];
  const pageNum = Number.parseInt(first(raw.page) ?? "1", 10);
  const audited = list === "audited";
  const keyOrNull = (v: string | undefined) =>
    audited && v && KEY.test(v) ? v : null;
  return {
    list,
    q: (first(raw.q) ?? "").trim().slice(0, 100),
    from,
    to,
    agent: uuidOrNull(first(raw.agent)),
    department: uuidOrNull(first(raw.department)),
    team: uuidOrNull(first(raw.team)),
    status: oneOf(status, STATUS_OPTIONS[list]),
    language: oneOf(first(raw.language), LANGUAGE_OPTIONS),
    compliance: audited
      ? oneOf(first(raw.compliance), COMPLIANCE_OPTIONS)
      : null,
    missed: keyOrNull(first(raw.missed)),
    rule: keyOrNull(first(raw.rule)),
    resolution: audited
      ? oneOf(first(raw.resolution), RESOLUTION_OPTIONS)
      : null,
    sort,
    dir,
    page:
      Number.isFinite(pageNum) && pageNum >= 1
        ? Math.min(pageNum, MAX_PAGE)
        : 1,
  };
}

/** Whether anything narrows the list (search or a filter), as opposed to tab, sort or page. */
export function hasFilters(p: CallListParams): boolean {
  return Boolean(
    p.q ||
    p.from ||
    p.to ||
    p.agent ||
    p.department ||
    p.team ||
    p.status ||
    p.language ||
    p.compliance ||
    p.missed ||
    p.rule ||
    p.resolution,
  );
}

/**
 * The query string for a view of the table, without the leading "?". Defaults are left out so
 * links stay short; a change of list drops the list-specific filters and the page.
 */
export function callListQuery(
  p: CallListParams,
  change: Partial<CallListParams> = {},
): string {
  const next: CallListParams = { ...p, ...change };
  if (change.list && change.list !== p.list) {
    next.status = change.status ?? null;
    next.compliance = change.compliance ?? null;
    next.missed = change.missed ?? null;
    next.rule = change.rule ?? null;
    next.resolution = change.resolution ?? null;
    if (next.list === "waiting" && next.sort === "score") {
      next.sort = "date";
      next.dir = DEFAULT_DIR.date;
    }
    if (!("page" in change)) next.page = 1;
  }
  const out = new URLSearchParams();
  if (next.list !== "audited") out.set("list", next.list);
  if (next.q) out.set("q", next.q);
  if (next.from) out.set("from", next.from);
  if (next.to) out.set("to", next.to);
  if (next.agent) out.set("agent", next.agent);
  if (next.department) out.set("department", next.department);
  if (next.team) out.set("team", next.team);
  if (next.status) out.set("status", next.status);
  if (next.language) out.set("language", next.language);
  if (next.list === "audited") {
    if (next.compliance) out.set("compliance", next.compliance);
    if (next.missed) out.set("missed", next.missed);
    if (next.rule) out.set("rule", next.rule);
    if (next.resolution) out.set("resolution", next.resolution);
  }
  if (next.sort !== "date") out.set("sort", next.sort);
  if (next.dir !== DEFAULT_DIR[next.sort]) out.set("dir", next.dir);
  if (next.page > 1) out.set("page", String(next.page));
  return out.toString();
}

/** The link a column header points to: the same column flips direction, another starts fresh. */
export function sortChange(
  p: CallListParams,
  sort: CallSort,
): Partial<CallListParams> {
  const dir: SortDir =
    p.sort === sort ? (p.dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[sort];
  return { sort, dir, page: 1 };
}

/**
 * A saved view keeps the list, filters and sorting but never the page. Whatever is stored is
 * read back through the same parser, so a tampered query can only produce a valid view.
 */
export function savedViewQuery(query: string): string {
  const raw: Raw = {};
  for (const [k, v] of new URLSearchParams(query.replace(/^\?/, "")))
    if (!(k in raw)) raw[k] = v;
  return callListQuery({ ...parseCallListParams(raw), page: 1 });
}

/**
 * UTC bounds for local calendar days: from the start of `from` to the end of `to` (exclusive),
 * for an organization `offsetHours` ahead of UTC.
 */
export function dayBounds(
  from: string | null,
  to: string | null,
  offsetHours: number,
): { from: string | null; to: string | null } {
  const start = (day: string, plusDays: number) => {
    const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
    return new Date(
      Date.UTC(y, m - 1, d + plusDays) - offsetHours * 3_600_000,
    ).toISOString();
  };
  return {
    from: from ? start(from, 0) : null,
    to: to ? start(to, 1) : null,
  };
}
