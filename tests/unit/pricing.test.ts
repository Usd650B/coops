import { describe, expect, it } from "vitest";
import {
  bandRate,
  durationBand,
  formatRate,
  formatTzs,
  quote,
  sliderSteps,
  tierFor,
  tierLabel,
  type PricingSettings,
  type PricingTier,
} from "@/lib/pricing/calculate";

// Deliberately out of order: tierFor must sort.
const tiers: PricingTier[] = [
  { minCalls: 1001, maxCalls: 5001, bandRatesUsd: [0.056, 0.079, 0.1, 0.133, 0.165] },
  { minCalls: 0, maxCalls: 1001, bandRatesUsd: [0.058, 0.081, 0.104, 0.137, 0.169] },
  { minCalls: 30001, maxCalls: null, bandRatesUsd: [0.05, 0.069, 0.087, 0.113, 0.142] },
  { minCalls: 10001, maxCalls: 30001, bandRatesUsd: [0.052, 0.071, 0.092, 0.121, 0.152] },
  { minCalls: 5001, maxCalls: 10001, bandRatesUsd: [0.054, 0.075, 0.096, 0.129, 0.162] },
];
const settings: PricingSettings = {
  freePilotCalls: 50,
  monthlyMinimumUsd: 192,
  annualDiscountPct: 10,
  setupFeeUsd: 288,
  rescoreRatePct: 50,
  audioRetentionDays: 90,
  maxCallMinutes: 15,
  enterpriseFromCalls: 100000,
  usdToTzs: 2600,
  calculatorMaxCalls: 100000,
  isDraft: false,
};

describe("tierFor", () => {
  it("uses half-open ranges regardless of input order", () => {
    expect(tierFor(0, tiers).minCalls).toBe(0);
    expect(tierFor(1000, tiers).minCalls).toBe(0);
    expect(tierFor(1001, tiers).minCalls).toBe(1001);
    expect(tierFor(30000, tiers).minCalls).toBe(10001);
    expect(tierFor(1_000_000, tiers).minCalls).toBe(30001);
  });
  it("throws without tiers", () => {
    expect(() => tierFor(10, [])).toThrow();
  });
  it("labels tiers like the price list", () => {
    expect(tierLabel(tierFor(0, tiers))).toBe("0 – 1,000");
    expect(tierLabel(tierFor(2000, tiers))).toBe("1,001 – 5,000");
    expect(tierLabel(tierFor(50000, tiers))).toBe("Over 30,000");
  });
});

describe("length bands", () => {
  it("matches the database's duration_band()", () => {
    expect(durationBand(null)).toBe(0);
    expect(durationBand(180_000)).toBe(0);
    expect(durationBand(180_001)).toBe(1);
    expect(durationBand(360_000)).toBe(1);
    expect(durationBand(540_000)).toBe(2);
    expect(durationBand(720_000)).toBe(3);
    expect(durationBand(900_000)).toBe(4);
    expect(durationBand(3_600_000)).toBe(4); // longer calls use the last band
  });
  it("reads a tier's rate for a band", () => {
    expect(bandRate(tierFor(0, tiers), 4)).toBe(0.169);
    expect(bandRate(tierFor(0, tiers), 9)).toBe(0.169);
  });
});

describe("quote", () => {
  it("applies the monthly minimum for small volumes", () => {
    const q = quote(500, 0, "monthly", tiers, settings);
    expect(q.usageUsd).toBe(29);
    expect(q.minimumApplied).toBe(true);
    expect(q.monthlyUsd).toBe(192);
    expect(q.setupFeeUsd).toBe(288);
  });

  it("prices calls at the tier and length rate", () => {
    const q = quote(20000, 1, "monthly", tiers, settings);
    expect(q.rateUsd).toBe(0.071);
    expect(q.monthlyUsd).toBe(1420);
    expect(q.minimumApplied).toBe(false);
  });

  it("takes 10% off every rate and waives the setup fee on annual plans", () => {
    const q = quote(20000, 1, "annual", tiers, settings);
    expect(q.listRateUsd).toBe(0.071);
    expect(q.rateUsd).toBe(0.0639);
    expect(q.monthlyUsd).toBe(1278);
    expect(q.setupFeeUsd).toBe(0);
  });

  it("flags volumes above the self-serve range", () => {
    expect(quote(100000, 0, "monthly", tiers, settings).enterprise).toBe(false);
    expect(quote(100001, 0, "monthly", tiers, settings).enterprise).toBe(true);
  });

  it("clamps negative and fractional input", () => {
    expect(quote(-5, 0, "monthly", tiers, settings).calls).toBe(0);
    expect(quote(10.9, 0, "monthly", tiers, settings).calls).toBe(10);
    expect(quote(0, 0, "monthly", tiers, settings).effectivePerCallUsd).toBe(0);
    expect(quote(10, 7, "monthly", tiers, settings).band).toBe(4);
  });
});

describe("formatting and slider", () => {
  it("shows per-call rates to a tenth of a cent", () => {
    expect(formatRate(0.058)).toBe("$0.058");
    expect(formatRate(0.0639)).toBe("$0.064");
  });
  it("rounds TZS to the nearest thousand", () => {
    expect(formatTzs(99, 2600)).toBe("TSh 257,000");
  });
  it("limits slider steps to the configured max", () => {
    expect(sliderSteps(20000).at(-1)).toBe(20000);
    expect(sliderSteps(50)).toEqual([50]);
  });
});
