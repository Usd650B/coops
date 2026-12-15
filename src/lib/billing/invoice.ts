/**
 * Invoice math, shared by the in-app usage meter and the monthly invoicing job. Pure functions;
 * every amount comes from the pricing tables.
 *
 * - Billing months follow East Africa Time (UTC+3, no daylight saving).
 * - Calls covered by the free trial are never charged.
 * - Each first-time score is charged at the month's tier rate for its length band.
 * - A call scored again is charged at the re-score share of that rate.
 * - The annual discount comes off usage while an annual commitment is in force.
 * - The monthly minimum (prorated in the month billing starts) applies after the discount.
 * - A monthly plan's first invoice carries the one-time setup fee.
 * - Tax (if configured) is charged on everything above.
 */
import { BAND_COUNT, bandRate, tierFor, type PricingTier } from "@/lib/pricing/calculate";

export const BILLING_TZ_OFFSET_HOURS = 3;
const DAY_MS = 86_400_000;

export type BillingTerms = {
  monthlyMinimumUsd: number;
  annualDiscountPct: number;
  setupFeeUsd: number;
  rescoreRatePct: number;
  usdToTzs: number;
  taxLabel: string;
  taxPct: number;
};

export type InvoiceInput = {
  /** Billable (non-free) first-time scores in the period, by length band. */
  bandCalls: number[];
  /** Billable re-scores in the period, by length band. */
  rescoreBandCalls: number[];
  freeCalls: number; // trial calls in the period, shown for information
  periodStart: string; // YYYY-MM-DD (EAT)
  periodEnd: string; // YYYY-MM-DD, exclusive
  activatedAt: string | null; // when paid billing started
  annual: boolean;
  /** True for a monthly plan that has not been charged the setup fee yet. */
  chargeSetupFee: boolean;
};

export type BandLine = { band: number; calls: number; rateUsd: number; amountUsd: number };

export type InvoiceAmounts = {
  calls: number;
  freeCalls: number;
  bandLines: BandLine[];
  /** The tier's shortest-band rate, kept on the invoice row for older screens. */
  pricePerCallUsd: number;
  rescoreCalls: number;
  rescoreUsd: number;
  usageUsd: number; // first-time scores at list rates
  discountPct: number;
  discountUsd: number;
  minimumUsd: number;
  minimumApplied: boolean;
  setupFeeUsd: number;
  subtotalUsd: number; // before tax
  taxLabel: string;
  taxPct: number;
  taxUsd: number;
  totalUsd: number;
  usdToTzs: number;
  totalTzs: number;
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Midnight East Africa Time at the start of a YYYY-MM-DD date, as an instant. */
export function eatMidnight(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, -BILLING_TZ_OFFSET_HOURS));
}

const iso = (y: number, m: number) =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;

/** The East-Africa-Time calendar month containing `now`. */
export function billingMonth(now: Date): { start: string; end: string } {
  const local = new Date(now.getTime() + BILLING_TZ_OFFSET_HOURS * 3_600_000);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth() + 1;
  return { start: iso(y, m), end: m === 12 ? iso(y + 1, 1) : iso(y, m + 1) };
}

/** The month before the one containing `now`: what the 1st-of-month job invoices. */
export function previousBillingMonth(now: Date): { start: string; end: string } {
  const current = billingMonth(now);
  return billingMonth(new Date(eatMidnight(current.start).getTime() - DAY_MS));
}

/** Share of the period during which paid billing was on (1 for a full month). */
export function activeShare(periodStart: string, periodEnd: string, activatedAt: string | null): number {
  const start = eatMidnight(periodStart).getTime();
  const end = eatMidnight(periodEnd).getTime();
  if (!activatedAt) return 1;
  const from = Math.max(start, new Date(activatedAt).getTime());
  if (from >= end) return 0;
  return (end - from) / (end - start);
}

export function tzsAmount(usd: number, rate: number): number {
  return Math.round(usd * rate);
}

const counts = (xs: number[]) =>
  Array.from({ length: BAND_COUNT }, (_, i) => Math.max(0, Math.floor(xs[i] ?? 0)));

export function buildInvoice(input: InvoiceInput, tiers: PricingTier[], terms: BillingTerms): InvoiceAmounts {
  const bandCalls = counts(input.bandCalls);
  const rescores = counts(input.rescoreBandCalls);
  const calls = bandCalls.reduce((a, b) => a + b, 0);
  const tier = tierFor(calls, tiers);

  const bandLines: BandLine[] = bandCalls
    .map((n, band) => {
      const rateUsd = bandRate(tier, band);
      return { band, calls: n, rateUsd, amountUsd: round2(n * rateUsd) };
    })
    .filter((l) => l.calls > 0);
  const usageUsd = round2(bandLines.reduce((a, l) => a + l.amountUsd, 0));
  const rescoreCalls = rescores.reduce((a, b) => a + b, 0);
  const rescoreUsd = round2(
    rescores.reduce((a, n, band) => a + n * bandRate(tier, band) * (terms.rescoreRatePct / 100), 0),
  );

  const discountPct = input.annual ? terms.annualDiscountPct : 0;
  const discountUsd = round2(((usageUsd + rescoreUsd) * discountPct) / 100);
  const net = round2(usageUsd + rescoreUsd - discountUsd);
  const share = activeShare(input.periodStart, input.periodEnd, input.activatedAt);
  const minimumUsd = round2(terms.monthlyMinimumUsd * share);
  const minimumApplied = net < minimumUsd;
  const setupFeeUsd = input.chargeSetupFee && !input.annual ? round2(terms.setupFeeUsd) : 0;
  const subtotalUsd = round2(Math.max(net, minimumUsd) + setupFeeUsd);
  const taxUsd = round2((subtotalUsd * terms.taxPct) / 100);
  const totalUsd = round2(subtotalUsd + taxUsd);
  return {
    calls,
    freeCalls: input.freeCalls,
    bandLines,
    pricePerCallUsd: bandRate(tier, 0),
    rescoreCalls,
    rescoreUsd,
    usageUsd,
    discountPct,
    discountUsd,
    minimumUsd,
    minimumApplied,
    setupFeeUsd,
    subtotalUsd,
    taxLabel: terms.taxLabel,
    taxPct: terms.taxPct,
    taxUsd,
    totalUsd,
    usdToTzs: terms.usdToTzs,
    totalTzs: tzsAmount(totalUsd, terms.usdToTzs),
  };
}

/** Calls still needed to reach the next, cheaper tier (null on the last tier). */
export function nextTier(calls: number, tiers: PricingTier[]): { callsToGo: number; tier: PricingTier } | null {
  const sorted = [...tiers].sort((a, b) => a.minCalls - b.minCalls);
  const next = sorted.find((t) => t.minCalls > calls);
  return next ? { callsToGo: next.minCalls - calls, tier: next } : null;
}

/** Due date: N days after issue. */
export function dueDate(issuedAt: Date, days: number): Date {
  return new Date(issuedAt.getTime() + days * DAY_MS);
}
