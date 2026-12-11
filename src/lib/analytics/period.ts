/** Reporting periods and small number helpers shared by analytics, insights and coaching. */

export const PERIODS = [
  { key: "7d", days: 7, label: "Last 7 days" },
  { key: "30d", days: 30, label: "Last 30 days" },
  { key: "90d", days: 90, label: "Last 90 days" },
] as const;

export type PeriodKey = (typeof PERIODS)[number]["key"];

/** Cookie holding the reporting period picked in the top bar; a page's ?p= overrides it. */
export const PERIOD_COOKIE = "coops_period";

export function isPeriodKey(v: unknown): v is PeriodKey {
  return PERIODS.some((p) => p.key === v);
}

export type Period = {
  key: PeriodKey;
  days: number;
  label: string;
  /** ISO bounds: [from, to) is the period, [prevFrom, from) the one before it. */
  from: string;
  to: string;
  prevFrom: string;
  bucket: "day" | "week";
};

const DAY = 86_400_000;

export function resolvePeriod(
  key: string | undefined,
  now = new Date(),
): Period {
  const p = PERIODS.find((x) => x.key === key) ?? PERIODS[1];
  const to = now.getTime();
  const from = to - p.days * DAY;
  return {
    key: p.key,
    days: p.days,
    label: p.label,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    prevFrom: new Date(from - p.days * DAY).toISOString(),
    bucket: p.days > 31 ? "week" : "day",
  };
}

/** Share as a whole-number-ish percentage, or null when there is nothing to divide by. */
export function rate(n: number, d: number): number | null {
  return d > 0 ? Math.round((n / d) * 1000) / 10 : null;
}

/** Change between two values, null when either is missing. */
export function delta(
  cur: number | null | undefined,
  prev: number | null | undefined,
) {
  if (cur == null || prev == null) return null;
  return Math.round((Number(cur) - Number(prev)) * 10) / 10;
}

export function num(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Every bucket start (YYYY-MM-DD) in the period, so a chart shows gaps as gaps. Buckets are the
 * period's own size unless another is asked for: days, ISO weeks or calendar months.
 */
export function bucketDates(
  period: Period,
  utcOffsetHours: number,
  bucket: "day" | "week" | "month" = period.bucket,
): string[] {
  const local = (iso: string) =>
    new Date(Date.parse(iso) + utcOffsetHours * 3_600_000);
  const start = local(period.from);
  const end = local(period.to);
  const d = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()),
  );
  if (bucket === "week") {
    // ISO weeks start on Monday, like date_trunc('week').
    const dow = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dow);
  }
  if (bucket === "month") d.setUTCDate(1);
  const out: string[] = [];
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    if (bucket === "month") d.setUTCMonth(d.getUTCMonth() + 1);
    else d.setUTCDate(d.getUTCDate() + (bucket === "week" ? 7 : 1));
  }
  return out;
}

/** UTC offset used for an organization's local day (matches public.org_utc_offset). */
export function orgUtcOffsetHours(country: string | null | undefined): number {
  return ["RW", "BI", "MW", "ZM", "ZW", "MZ", "CD"].includes(country ?? "")
    ? 2
    : 3;
}

/** An IANA time zone with the organization's UTC offset, for showing dates and times. */
export function orgTimeZone(country: string | null | undefined): string {
  return orgUtcOffsetHours(country) === 2 ? "Africa/Maputo" : "Africa/Nairobi";
}
