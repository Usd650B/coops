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

const tiers: PricingTier[] = [
  { minCalls: 0, maxCalls: 2000, pricePerCallUsd: 0.15 },
  { minCalls: 2000, maxCalls: 10000, pricePerCallUsd: 0.1 },
  { minCalls: 10000, maxCalls: null, pricePerCallUsd: 0.07 },
];
const terms: BillingTerms = { monthlyMinimumUsd: 99, annualDiscountPct: 10, usdToTzs: 2600, taxLabel: "VAT", taxPct: 0 };
const full = { periodStart: "2026-11-01", periodEnd: "2026-12-01", activatedAt: "2026-10-15T00:00:00Z", freeCalls: 0, annual: false };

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
  it("charges usage at the tier for the month's volume", () => {
    const inv = buildInvoice({ ...full, calls: 3000 }, tiers, terms);
    expect(inv.pricePerCallUsd).toBe(0.1);
    expect(inv.usageUsd).toBe(300);
    expect(inv.minimumApplied).toBe(false);
    expect(inv.totalUsd).toBe(300);
    expect(inv.totalTzs).toBe(780000);
  });
  it("applies the monthly minimum when usage is below it", () => {
    const inv = buildInvoice({ ...full, calls: 100 }, tiers, terms);
    expect(inv.usageUsd).toBe(15);
    expect(inv.minimumApplied).toBe(true);
    expect(inv.totalUsd).toBe(99);
  });
  it("prorates the minimum in the first month", () => {
    const inv = buildInvoice(
      { ...full, calls: 0, activatedAt: eatMidnight("2026-11-16").toISOString() },
      tiers,
      terms,
    );
    expect(inv.minimumUsd).toBe(49.5);
    expect(inv.totalUsd).toBe(49.5);
  });
  it("takes the annual discount, then tax on the discounted amount", () => {
    const inv = buildInvoice({ ...full, calls: 3000, annual: true }, tiers, { ...terms, taxPct: 18 });
    expect(inv.discountUsd).toBe(30);
    expect(inv.taxUsd).toBe(48.6);
    expect(inv.totalUsd).toBe(318.6);
  });
  it("never charges free pilot calls", () => {
    const inv = buildInvoice({ ...full, calls: 0, freeCalls: 50 }, tiers, { ...terms, monthlyMinimumUsd: 0 });
    expect(inv.freeCalls).toBe(50);
    expect(inv.totalUsd).toBe(0);
  });
});

describe("helpers", () => {
  it("rounds shillings to whole units", () => {
    expect(tzsAmount(12.345, 2600)).toBe(32097);
  });
  it("names the next cheaper tier", () => {
    expect(nextTier(1500, tiers)).toEqual({ callsToGo: 500, pricePerCallUsd: 0.1 });
    expect(nextTier(20000, tiers)).toBeNull();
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
