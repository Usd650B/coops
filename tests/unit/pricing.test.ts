import { describe, expect, it } from "vitest";
import { formatTzs, quote, sliderSteps, tierFor, type PricingSettings, type PricingTier } from "@/lib/pricing/calculate";

const tiers: PricingTier[] = [
  { minCalls: 2000, maxCalls: 10000, pricePerCallUsd: 0.1 },
  { minCalls: 0, maxCalls: 2000, pricePerCallUsd: 0.15 },
  { minCalls: 50000, maxCalls: null, pricePerCallUsd: 0.05 },
  { minCalls: 10000, maxCalls: 50000, pricePerCallUsd: 0.07 },
];
const settings: PricingSettings = {
  freePilotCalls: 50,
  monthlyMinimumUsd: 99,
  annualDiscountPct: 10,
  usdToTzs: 2600,
  calculatorMaxCalls: 200000,
  isDraft: true,
};

describe("tierFor", () => {
  it("uses half-open ranges regardless of input order", () => {
    expect(tierFor(0, tiers).pricePerCallUsd).toBe(0.15);
    expect(tierFor(1999, tiers).pricePerCallUsd).toBe(0.15);
    expect(tierFor(2000, tiers).pricePerCallUsd).toBe(0.1);
    expect(tierFor(49999, tiers).pricePerCallUsd).toBe(0.07);
    expect(tierFor(1_000_000, tiers).pricePerCallUsd).toBe(0.05);
  });
  it("throws without tiers", () => {
    expect(() => tierFor(10, [])).toThrow();
  });
});

describe("quote", () => {
  it("applies the monthly minimum for small volumes", () => {
    const q = quote(500, tiers, settings);
    expect(q.usageUsd).toBe(75);
    expect(q.minimumApplied).toBe(true);
    expect(q.monthlyUsd).toBe(99);
  });

  it("prices the whole volume at its tier rate", () => {
    const q = quote(20000, tiers, settings);
    expect(q.pricePerCallUsd).toBe(0.07);
    expect(q.monthlyUsd).toBe(1400);
    expect(q.minimumApplied).toBe(false);
  });

  it("applies the annual discount", () => {
    const q = quote(20000, tiers, settings);
    expect(q.annualMonthlyUsd).toBe(1260);
    expect(q.annualSavingsUsd).toBe(1680);
  });

  it("clamps negative and fractional input", () => {
    expect(quote(-5, tiers, settings).calls).toBe(0);
    expect(quote(10.9, tiers, settings).calls).toBe(10);
    expect(quote(0, tiers, settings).effectivePerCallUsd).toBe(0);
  });
});

describe("formatting and slider", () => {
  it("rounds TZS to the nearest thousand", () => {
    expect(formatTzs(99, 2600)).toBe("TSh 257,000");
  });
  it("limits slider steps to the configured max", () => {
    expect(sliderSteps(20000).at(-1)).toBe(20000);
    expect(sliderSteps(50)).toEqual([50]);
  });
});
