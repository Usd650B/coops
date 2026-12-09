/**
 * Pricing math, shared by the landing-page calculator and (Phase 7) invoicing.
 * Pure functions only; all amounts come from the pricing tables, never hard-coded.
 *
 * Model: volume pricing — every billable call in the month is charged at the rate of the
 * tier the month's volume falls into — subject to a monthly minimum. The free pilot covers
 * an organization's first N calls once (not per month), so it isn't part of monthly quotes.
 */

export type PricingTier = { minCalls: number; maxCalls: number | null; pricePerCallUsd: number };

export type PricingSettings = {
  freePilotCalls: number;
  monthlyMinimumUsd: number;
  annualDiscountPct: number;
  usdToTzs: number;
  calculatorMaxCalls: number;
  isDraft: boolean;
};

export type Quote = {
  calls: number;
  tier: PricingTier;
  pricePerCallUsd: number;
  usageUsd: number;
  minimumApplied: boolean;
  monthlyUsd: number;
  effectivePerCallUsd: number;
  annualMonthlyUsd: number; // per-month price when billed annually
  annualSavingsUsd: number; // per year
};

/** Tiers are half-open ranges [minCalls, maxCalls). The last tier may be open-ended. */
export function tierFor(calls: number, tiers: PricingTier[]): PricingTier {
  if (tiers.length === 0) throw new Error("No pricing tiers configured");
  const sorted = [...tiers].sort((a, b) => a.minCalls - b.minCalls);
  const found = sorted.find((t) => calls >= t.minCalls && (t.maxCalls === null || calls < t.maxCalls));
  return found ?? sorted[sorted.length - 1]!;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function quote(callsInput: number, tiers: PricingTier[], settings: PricingSettings): Quote {
  const calls = Math.max(0, Math.floor(callsInput));
  const tier = tierFor(calls, tiers);
  const usageUsd = round2(calls * tier.pricePerCallUsd);
  const minimumApplied = usageUsd < settings.monthlyMinimumUsd;
  const monthlyUsd = round2(Math.max(usageUsd, settings.monthlyMinimumUsd));
  const factor = 1 - settings.annualDiscountPct / 100;
  const annualMonthlyUsd = round2(monthlyUsd * factor);
  return {
    calls,
    tier,
    pricePerCallUsd: tier.pricePerCallUsd,
    usageUsd,
    minimumApplied,
    monthlyUsd,
    effectivePerCallUsd: calls > 0 ? monthlyUsd / calls : 0,
    annualMonthlyUsd,
    annualSavingsUsd: round2((monthlyUsd - annualMonthlyUsd) * 12),
  };
}

export function formatUsd(amount: number, opts: { cents?: boolean } = {}) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts.cents ? 2 : 0,
    maximumFractionDigits: opts.cents ? 3 : 0,
  }).format(amount);
}

/** TZS is shown rounded to the nearest 1,000 shillings — it's an indicative conversion. */
export function formatTzs(usd: number, rate: number) {
  const tzs = Math.round((usd * rate) / 1000) * 1000;
  return `TSh ${new Intl.NumberFormat("en-US").format(tzs)}`;
}

/** Slider positions → call volumes on a log-ish scale so small centers get resolution too. */
export const SLIDER_STEPS = [
  100, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 30000, 40000, 50000, 75000,
  100000, 150000, 200000, 300000, 500000,
] as const;

export function sliderSteps(max: number): number[] {
  const steps = SLIDER_STEPS.filter((s) => s <= max);
  return steps.length ? steps : [max];
}
