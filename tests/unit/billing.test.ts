import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PricingTier } from "@/lib/pricing/calculate";
import {
  activeShare,
  billingMonth,
  buildInvoice,
  eatMidnight,
  nextTier,
  previousBillingMonth,
  tzsAmount,
  type BillingTerms,
} from "@/lib/billing/invoice";
import { createTokenXml, dpoDate, readVerifyResponse, verifyTokenXml, xmlTag } from "@/lib/billing/providers/dpo";
import { flutterwaveWebhookAuthentic, readFlutterwaveVerify } from "@/lib/billing/providers/flutterwave";

// The published price list (USD per call by length band).
const tiers: PricingTier[] = [
  { minCalls: 0, maxCalls: 1001, bandRatesUsd: [0.058, 0.081, 0.104, 0.137, 0.169] },
  { minCalls: 1001, maxCalls: 5001, bandRatesUsd: [0.056, 0.079, 0.1, 0.133, 0.165] },
  { minCalls: 5001, maxCalls: 10001, bandRatesUsd: [0.054, 0.075, 0.096, 0.129, 0.162] },
  { minCalls: 10001, maxCalls: 30001, bandRatesUsd: [0.052, 0.071, 0.092, 0.121, 0.152] },
  { minCalls: 30001, maxCalls: null, bandRatesUsd: [0.05, 0.069, 0.087, 0.113, 0.142] },
];
const terms: BillingTerms = {
  monthlyMinimumUsd: 192,
  annualDiscountPct: 10,
  setupFeeUsd: 288,
  rescoreRatePct: 50,
  usdToTzs: 2600,
  taxLabel: "VAT",
  taxPct: 0,
};
const full = {
  periodStart: "2026-11-01",
  periodEnd: "2026-12-01",
  activatedAt: "2026-10-15T00:00:00Z",
  freeCalls: 0,
  annual: false,
  bandCalls: [0, 0, 0, 0, 0],
  rescoreBandCalls: [0, 0, 0, 0, 0],
  chargeSetupFee: false,
};

describe("billing months (East Africa Time)", () => {
  it("starts months at midnight UTC+3", () => {
    expect(eatMidnight("2026-12-01").toISOString()).toBe("2026-11-30T21:00:00.000Z");
  });
  it("puts the evening of the 30th UTC into the next month locally", () => {
    expect(billingMonth(new Date("2026-11-30T22:00:00Z"))).toEqual({ start: "2026-12-01", end: "2027-01-01" });
    expect(billingMonth(new Date("2026-11-30T20:59:00Z"))).toEqual({ start: "2026-11-01", end: "2026-12-01" });
  });
  it("finds the previous month across a year boundary", () => {
    expect(previousBillingMonth(new Date("2027-01-01T00:30:00Z"))).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });
});

describe("activeShare", () => {
  it("is 1 for a month that billing was on throughout", () => {
    expect(activeShare("2026-11-01", "2026-12-01", "2026-10-01T00:00:00Z")).toBe(1);
  });
  it("prorates the month billing started", () => {
    // Activated at local midnight on 16 November: 15 of 30 days.
    expect(activeShare("2026-11-01", "2026-12-01", eatMidnight("2026-11-16").toISOString())).toBeCloseTo(0.5, 5);
  });
  it("is 0 when billing started after the period", () => {
    expect(activeShare("2026-11-01", "2026-12-01", "2026-12-05T00:00:00Z")).toBe(0);
  });
});

describe("buildInvoice", () => {
  it("charges each call at its tier and length rate", () => {
    const inv = buildInvoice({ ...full, bandCalls: [3000, 1000, 0, 0, 0] }, tiers, terms);
    expect(inv.calls).toBe(4000);
    expect(inv.bandLines).toEqual([
      { band: 0, calls: 3000, rateUsd: 0.056, amountUsd: 168 },
      { band: 1, calls: 1000, rateUsd: 0.079, amountUsd: 79 },
    ]);
    expect(inv.usageUsd).toBe(247);
    expect(inv.minimumApplied).toBe(false);
    expect(inv.totalUsd).toBe(247);
    expect(inv.totalTzs).toBe(642200);
  });
  it("picks the tier from the month's total volume", () => {
    const inv = buildInvoice({ ...full, bandCalls: [500, 600, 0, 0, 0] }, tiers, terms);
    expect(inv.pricePerCallUsd).toBe(0.056); // 1,100 calls: second tier
  });
  it("applies the monthly minimum when usage is below it", () => {
    const inv = buildInvoice({ ...full, bandCalls: [100, 0, 0, 0, 0] }, tiers, terms);
    expect(inv.usageUsd).toBe(5.8);
    expect(inv.minimumApplied).toBe(true);
    expect(inv.totalUsd).toBe(192);
  });
  it("prorates the minimum in the first month", () => {
    const inv = buildInvoice({ ...full, activatedAt: eatMidnight("2026-11-16").toISOString() }, tiers, terms);
    expect(inv.minimumUsd).toBe(96);
    expect(inv.totalUsd).toBe(96);
  });
  it("charges re-scores at the re-score share of the rate", () => {
    const inv = buildInvoice(
      { ...full, bandCalls: [3000, 1000, 0, 0, 0], rescoreBandCalls: [100, 0, 0, 0, 0] },
      tiers,
      terms,
    );
    expect(inv.rescoreCalls).toBe(100);
    expect(inv.rescoreUsd).toBe(2.8);
    expect(inv.totalUsd).toBe(249.8);
  });
  it("adds the setup fee to a monthly plan's first invoice", () => {
    const inv = buildInvoice({ ...full, bandCalls: [3000, 1000, 0, 0, 0], chargeSetupFee: true }, tiers, terms);
    expect(inv.setupFeeUsd).toBe(288);
    expect(inv.totalUsd).toBe(535);
  });
  it("takes the annual discount off usage, waives the setup fee, then adds tax", () => {
    const inv = buildInvoice(
      { ...full, bandCalls: [3000, 1000, 0, 0, 0], annual: true, chargeSetupFee: true },
      tiers,
      { ...terms, taxPct: 18 },
    );
    expect(inv.discountUsd).toBe(24.7);
    expect(inv.setupFeeUsd).toBe(0);
    expect(inv.taxUsd).toBe(40.01);
    expect(inv.totalUsd).toBe(262.31);
  });
  it("never charges free trial calls", () => {
    const inv = buildInvoice({ ...full, freeCalls: 50 }, tiers, { ...terms, monthlyMinimumUsd: 0 });
    expect(inv.freeCalls).toBe(50);
    expect(inv.totalUsd).toBe(0);
  });
});

describe("helpers", () => {
  it("rounds shillings to whole units", () => {
    expect(tzsAmount(12.345, 2600)).toBe(32097);
  });
  it("names the next tier", () => {
    expect(nextTier(1500, tiers)).toEqual({ callsToGo: 3501, tier: tiers[2] });
    expect(nextTier(40000, tiers)).toBeNull();
  });
});

describe("DPO Pay", () => {
  const cfg = { companyToken: "TOKEN&1", serviceType: "3854", apiUrl: "https://x/API/v6/", paymentUrl: "https://x/pay?ID=" };
  const input = {
    paymentId: "8a6f0d7e-1111-4111-8111-111111111111",
    invoiceNumber: "CP-2026-000001",
    amount: 318.6,
    currency: "USD" as const,
    description: "Coops invoice CP-2026-000001",
    customer: { email: "billing@example.co.tz", name: "Benki <Test> Ltd" },
    returnUrl: "https://app.example/api/billing/return?payment=1",
    cancelUrl: "https://app.example/api/billing/return?payment=1&cancelled=1",
  };

  it("builds a createToken request with escaped values", () => {
    const xml = createTokenXml(cfg, input, new Date("2026-12-01T08:05:00Z"));
    expect(xmlTag(xml, "Request")).toBe("createToken");
    expect(xml).toContain("<CompanyToken>TOKEN&amp;1</CompanyToken>");
    expect(xmlTag(xml, "PaymentAmount")).toBe("318.60");
    expect(xmlTag(xml, "CompanyRef")).toBe(input.paymentId);
    expect(xml).toContain("payment=1&amp;cancelled=1");
    expect(xml).toContain("<customerFirstName>Benki</customerFirstName>");
    expect(xml).toContain("&lt;Test&gt;");
    expect(xmlTag(xml, "ServiceDate")).toBe("2026/12/01 08:05");
  });
  it("sends whole shillings for TZS", () => {
    expect(xmlTag(createTokenXml(cfg, { ...input, currency: "TZS", amount: 828360 }), "PaymentAmount")).toBe("828360");
  });
  it("formats ServiceDate", () => {
    expect(dpoDate(new Date("2027-01-09T23:59:00Z"))).toBe("2027/01/09 23:59");
  });
  it("builds verifyToken", () => {
    expect(xmlTag(verifyTokenXml(cfg, "ABC-123"), "TransactionToken")).toBe("ABC-123");
  });
  it("maps verifyToken results", () => {
    const paid = readVerifyResponse(
      "<API3G><Result>000</Result><ResultExplanation>Transaction paid</ResultExplanation><TransactionAmount>318.60</TransactionAmount><TransactionCurrency>usd</TransactionCurrency></API3G>",
    );
    expect(paid).toMatchObject({ status: "succeeded", amount: 318.6, currency: "USD" });
    expect(readVerifyResponse("<API3G><Result>900</Result></API3G>").status).toBe("pending");
    expect(readVerifyResponse("<API3G><Result>901</Result></API3G>").status).toBe("failed");
    expect(readVerifyResponse("<API3G><Result>904</Result></API3G>").status).toBe("cancelled");
    expect(() => readVerifyResponse("<API3G><Result>802</Result></API3G>")).toThrow(/802/);
  });
});

describe("Flutterwave", () => {
  const ref = "8a6f0d7e-1111-4111-8111-111111111111";
  it("reads a successful verification", () => {
    expect(
      readFlutterwaveVerify({ status: "success", data: { tx_ref: ref, status: "successful", amount: 318.6, currency: "USD" } }, ref),
    ).toMatchObject({ status: "succeeded", amount: 318.6, currency: "USD" });
  });
  it("treats a missing transaction as not paid yet", () => {
    expect(readFlutterwaveVerify({ status: "error", message: "No transaction was found" }, ref).status).toBe("pending");
  });
  it("rejects a verification for another reference", () => {
    expect(readFlutterwaveVerify({ status: "success", data: { tx_ref: "other", status: "successful" } }, ref).status).toBe("failed");
  });
  it("accepts the v3 verif-hash header or an HMAC signature", () => {
    const body = '{"event":"charge.completed"}';
    const sig = createHmac("sha256", "s3cret").update(body).digest("base64");
    expect(flutterwaveWebhookAuthentic({ verifHash: "s3cret", signature: null }, body, "s3cret")).toBe(true);
    expect(flutterwaveWebhookAuthentic({ verifHash: null, signature: sig }, body, "s3cret")).toBe(true);
    expect(flutterwaveWebhookAuthentic({ verifHash: "nope", signature: null }, body, "s3cret")).toBe(false);
    expect(flutterwaveWebhookAuthentic({ verifHash: "s3cret", signature: null }, body, "")).toBe(false);
  });
});
