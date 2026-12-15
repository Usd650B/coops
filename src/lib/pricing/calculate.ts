/**
 * Pricing math, shared by the pricing page, the in-app usage meter and invoicing.
 * Pure functions only; all amounts come from the pricing tables, never hard-coded.
 *
 * Model: every scored call is charged at the rate for the tier the month's volume falls into
 * and for the call's length band, subject to a monthly minimum. Annual plans take the annual
 * discount off every rate and pay no setup fee; monthly plans pay a one-time setup fee. The
 * free trial covers an organization's first N scored calls once (not per month).
 */

/** Length bands, in minutes. A call over the last bound is charged in the last band. */
export const DURATION_BANDS = [
  { label: "0–3 min", short: "0–3m", maxMinutes: 3 },
  { label: "3–6 min", short: "3–6m", maxMinutes: 6 },
  { label: "6–9 min", short: "6–9m", maxMinutes: 9 },
  { label: "9–12 min", short: "9–12m", maxMinutes: 12 },
  { label: "12–15 min", short: "12–15m", maxMinutes: 15 },
] as const;

export const BAND_COUNT = DURATION_BANDS.length;

/** The band for a call length (same rule as the database's duration_band()). */
export function durationBand(durationMs: number | null | undefined): number {
  if (durationMs == null || durationMs <= 0) return 0;
  const i = DURATION_BANDS.findIndex((b) => durationMs <= b.maxMinutes * 60_000);
  return i === -1 ? BAND_COUNT - 1 : i;
}

export type PricingTier = {
  minCalls: number;
  maxCalls: number | null;
  /** USD per call, one rate per length band. */
  bandRatesUsd: number[];
};

export type PricingSettings = {
  freePilotCalls: number;
  monthlyMinimumUsd: number;
  annualDiscountPct: number;
  setupFeeUsd: number;
  rescoreRatePct: number;
  audioRetentionDays: number;
  maxCallMinutes: number;
  enterpriseFromCalls: number;
  usdToTzs: number;
  calculatorMaxCalls: number;
  isDraft: boolean;
};

export type BillingChoice = "monthly" | "annual";

export type Quote = {
  calls: number;
  band: number;
  tier: PricingTier;
  /** List rate for the band, before any annual discount. */
  listRateUsd: number;
  /** Rate actually charged (annual discount applied). */
  rateUsd: number;
  usageUsd: number;
  minimumApplied: boolean;
  monthlyUsd: number;
  effectivePerCallUsd: number;
  setupFeeUsd: number;
  /** Over the self-serve range: priced by quote. */
  enterprise: boolean;
};

/** Tiers are half-open ranges [minCalls, maxCalls). The last tier may be open-ended. */
export function tierFor(calls: number, tiers: PricingTier[]): PricingTier {
  if (tiers.length === 0) throw new Error("No pricing tiers configured");
  const sorted = [...tiers].sort((a, b) => a.minCalls - b.minCalls);
  const found = sorted.find((t) => calls >= t.minCalls && (t.maxCalls === null || calls < t.maxCalls));
  return found ?? sorted[sorted.length - 1]!;
}

/** A tier's rate for a band (the last band's rate for anything longer). */
export function bandRate(tier: PricingTier, band: number): number {
  const i = Math.min(Math.max(0, Math.floor(band)), tier.bandRatesUsd.length - 1);
  return tier.bandRatesUsd[i] ?? 0;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10_000) / 10_000;

/** Monthly estimate for a volume of calls of one typical length. */
export function quote(
  callsInput: number,
  bandInput: number,
  billing: BillingChoice,
  tiers: PricingTier[],
  settings: PricingSettings,
): Quote {
  const calls = Math.max(0, Math.floor(callsInput));
  const band = Math.min(Math.max(0, Math.floor(bandInput)), BAND_COUNT - 1);
  const tier = tierFor(calls, tiers);
  const listRateUsd = bandRate(tier, band);
  const discount = billing === "annual" ? settings.annualDiscountPct / 100 : 0;
  const rateUsd = round4(listRateUsd * (1 - discount));
  const usageUsd = round2(calls * rateUsd);
  const minimumApplied = usageUsd < settings.monthlyMinimumUsd;
  const monthlyUsd = round2(Math.max(usageUsd, settings.monthlyMinimumUsd));
  return {
    calls,
    band,
    tier,
    listRateUsd,
    rateUsd,
    usageUsd,
    minimumApplied,
    monthlyUsd,
    effectivePerCallUsd: calls > 0 ? monthlyUsd / calls : 0,
    setupFeeUsd: billing === "monthly" ? settings.setupFeeUsd : 0,
    enterprise: calls > settings.enterpriseFromCalls,
  };
}

/** "0 – 1,000", "1,001 – 5,000", "Over 30,000" for a tier. */
export function tierLabel(tier: PricingTier): string {
  const n = (v: number) => v.toLocaleString("en-US");
  if (tier.maxCalls === null) return `Over ${n(Math.max(0, tier.minCalls - 1))}`;
  return `${n(tier.minCalls)} – ${n(tier.maxCalls - 1)}`;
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

/** Rate formatting: three decimals for per-call prices ($0.058). */
export function formatRate(amount: number) {
  return `$${amount.toFixed(3)}`;
}

export function sliderSteps(max: number): number[] {
  const steps = SLIDER_STEPS.filter((s) => s <= max);
  return steps.length ? steps : [max];
}
