/**
 * Invoice math, shared by the in-app usage meter and the monthly invoicing job. Pure functions;
 * every amount comes from the pricing tables.
 *
 * - Billing months follow East Africa Time (UTC+3, no daylight saving).
 * - Calls covered by the free pilot are never charged.
 * - The monthly minimum is prorated in the month billing starts.
 * - The annual discount applies while an annual commitment is in force.
 * - Tax (if configured) is charged on the discounted subtotal.
 */
import { tierFor, type PricingTier } from "@/lib/pricing/calculate";

export const BILLING_TZ_OFFSET_HOURS = 3;
const DAY_MS = 86_400_000;

export type BillingTerms = {
  monthlyMinimumUsd: number;
  annualDiscountPct: number;
  usdToTzs: number;
  taxLabel: string;
  taxPct: number;
};

export type InvoiceInput = {
  calls: number; // billable (non-free) scored calls
  freeCalls: number; // pilot calls in the period, shown for information
  periodStart: string; // YYYY-MM-DD (EAT)
  periodEnd: string; // YYYY-MM-DD, exclusive
  activatedAt: string | null; // when paid billing started
  annual: boolean;
};

export type InvoiceAmounts = {
  calls: number;
  freeCalls: number;
  pricePerCallUsd: number;
  usageUsd: number;
  minimumUsd: number;
  minimumApplied: boolean;
  subtotalUsd: number;
  discountPct: number;
  discountUsd: number;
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

export function buildInvoice(input: InvoiceInput, tiers: PricingTier[], terms: BillingTerms): InvoiceAmounts {
  const calls = Math.max(0, Math.floor(input.calls));
  const tier = tierFor(calls, tiers);
  const usageUsd = round2(calls * tier.pricePerCallUsd);
  const share = activeShare(input.periodStart, input.periodEnd, input.activatedAt);
  const minimumUsd = round2(terms.monthlyMinimumUsd * share);
  const minimumApplied = usageUsd < minimumUsd;
  const subtotalUsd = round2(Math.max(usageUsd, minimumUsd));
  const discountPct = input.annual ? terms.annualDiscountPct : 0;
  const discountUsd = round2((subtotalUsd * discountPct) / 100);
  const taxUsd = round2(((subtotalUsd - discountUsd) * terms.taxPct) / 100);
  const totalUsd = round2(subtotalUsd - discountUsd + taxUsd);
  return {
    calls,
    freeCalls: input.freeCalls,
    pricePerCallUsd: tier.pricePerCallUsd,
    usageUsd,
    minimumUsd,
    minimumApplied,
    subtotalUsd,
    discountPct,
    discountUsd,
    taxLabel: terms.taxLabel,
    taxPct: terms.taxPct,
    taxUsd,
    totalUsd,
    usdToTzs: terms.usdToTzs,
    totalTzs: tzsAmount(totalUsd, terms.usdToTzs),
  };
}

/** Calls still needed to reach the next, cheaper tier (null on the last tier). */
export function nextTier(calls: number, tiers: PricingTier[]): { callsToGo: number; pricePerCallUsd: number } | null {
  const sorted = [...tiers].sort((a, b) => a.minCalls - b.minCalls);
  const next = sorted.find((t) => t.minCalls > calls);
  return next ? { callsToGo: next.minCalls - calls, pricePerCallUsd: next.pricePerCallUsd } : null;
}

/** Due date: N days after issue. */
export function dueDate(issuedAt: Date, days: number): Date {
  return new Date(issuedAt.getTime() + days * DAY_MS);
}
