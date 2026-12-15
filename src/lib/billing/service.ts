import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { BAND_COUNT, type PricingTier } from "@/lib/pricing/calculate";
import { formatUsd } from "@/lib/pricing/calculate";
import type {
  BillingCurrency,
  Database,
  InvoiceRow,
  Json,
  PaymentRow,
  SubscriptionRow,
} from "@/lib/supabase/database.types";
import {
  billingMonth,
  buildInvoice,
  dueDate,
  eatMidnight,
  previousBillingMonth,
  tzsAmount,
  type BillingTerms,
} from "./invoice";
import { billingStatusEmail, invoiceIssuedEmail, paymentReceivedEmail } from "./emails";
import { PaymentProviderError, providerFor } from "./providers";

type Db = SupabaseClient<Database>;

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
export const billingUrl = (slug: string) => `${siteUrl()}/app/${slug}/settings/billing`;
export const invoiceUrl = (slug: string, id: string) => `${billingUrl(slug)}/invoices/${id}`;

export type Pricing = {
  tiers: PricingTier[];
  terms: BillingTerms;
  freePilotCalls: number;
  dueDays: number;
  graceDays: number;
  audioRetentionDays: number;
  maxCallMinutes: number;
  enterpriseFromCalls: number;
};

export async function loadPricing(db: Db): Promise<Pricing> {
  const [settings, tiers] = await Promise.all([
    db.from("pricing_settings").select("*").single(),
    db.from("pricing_tiers").select("*").order("min_calls"),
  ]);
  if (settings.error || !settings.data || tiers.error || !tiers.data?.length)
    throw new Error("Pricing is not configured");
  const s = settings.data;
  return {
    tiers: tiers.data.map((t) => ({
      minCalls: t.min_calls,
      maxCalls: t.max_calls,
      bandRatesUsd: (t.band_rates_usd ?? []).map(Number),
    })),
    terms: {
      monthlyMinimumUsd: Number(s.monthly_minimum_usd),
      annualDiscountPct: Number(s.annual_discount_pct),
      setupFeeUsd: Number(s.setup_fee_usd),
      rescoreRatePct: Number(s.rescore_rate_pct),
      usdToTzs: Number(s.usd_to_tzs),
      taxLabel: s.tax_label,
      taxPct: Number(s.tax_pct),
    },
    freePilotCalls: s.free_pilot_calls,
    dueDays: s.invoice_due_days,
    graceDays: s.suspend_after_days,
    audioRetentionDays: s.audio_retention_days,
    maxCallMinutes: s.max_call_minutes,
    enterpriseFromCalls: s.enterprise_from_calls,
  };
}

type EventFilter = {
  orgId: string;
  free: boolean;
  from?: string;
  before?: string;
  uninvoiced?: boolean;
};

/** Counts usage or re-score events by length band (head counts: no row limits). */
export async function countByBand(db: Db, table: "usage_events" | "rescore_events", f: EventFilter): Promise<number[]> {
  return Promise.all(
    Array.from({ length: BAND_COUNT }, async (_, band) => {
      let q = db
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("org_id", f.orgId)
        .eq("free", f.free)
        .eq("duration_band", band);
      if (f.from) q = q.gte("occurred_at", f.from);
      if (f.before) q = q.lt("occurred_at", f.before);
      if (f.uninvoiced) q = q.is("invoice_id", null);
      const { count, error } = await q;
      if (error) throw new Error(`Counting ${table} failed: ${error.message}`);
      return count ?? 0;
    }),
  );
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** A monthly plan pays the setup fee once: on its first invoice that carries one. */
async function setupFeeDue(db: Db, orgId: string, billing: SubscriptionRow["billing_period"]) {
  if (billing !== "monthly") return false;
  const { count } = await db
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .gt("setup_fee_usd", 0)
    .neq("status", "void");
  return (count ?? 0) === 0;
}

export const annualInForce = (sub: Pick<SubscriptionRow, "billing_period" | "term_ends_at">, at = new Date()) =>
  sub.billing_period === "annual" && (!sub.term_ends_at || new Date(sub.term_ends_at) > at);

/** Usage meter for the billing page (RLS client: owners and admins). */
export async function billingOverview(db: Db, orgId: string, now = new Date()) {
  const month = billingMonth(now);
  const from = eatMidnight(month.start).toISOString();
  const [pricing, sub, bandCalls, freeBands, rescoreBands, pilotUsed] = await Promise.all([
    loadPricing(db),
    db.from("subscriptions").select("*").eq("org_id", orgId).maybeSingle(),
    countByBand(db, "usage_events", { orgId, free: false, from }),
    countByBand(db, "usage_events", { orgId, free: true, from }),
    countByBand(db, "rescore_events", { orgId, free: false, from }),
    db
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId)
      .eq("audited", true)
      .not("status", "in", "(failed,uploading)"),
  ]);
  const subscription = sub.data;
  const estimate =
    subscription && subscription.status !== "pilot"
      ? buildInvoice(
          {
            bandCalls,
            rescoreBandCalls: rescoreBands,
            freeCalls: sum(freeBands),
            periodStart: month.start,
            periodEnd: month.end,
            activatedAt: subscription.activated_at,
            annual: annualInForce(subscription, now),
            chargeSetupFee: await setupFeeDue(db, orgId, subscription.billing_period),
          },
          pricing.tiers,
          pricing.terms,
        )
      : null;
  return {
    pricing,
    subscription,
    month,
    billedCalls: sum(bandCalls),
    /** Every scored call this month (trial and paid), by length band. */
    bandMix: bandCalls.map((n, i) => n + (freeBands[i] ?? 0)),
    rescoresThisMonth: sum(rescoreBands),
    freeCallsThisMonth: sum(freeBands),
    pilotUsed: Math.min(pilotUsed.count ?? 0, pricing.freePilotCalls),
    estimate,
  };
}

// ---------------------------------------------------------------------------
// Monthly invoicing (service role)
// ---------------------------------------------------------------------------

export async function issueMonthlyInvoices(now = new Date(), period = previousBillingMonth(now)) {
  const db = createAdminClient();
  const pricing = await loadPricing(db);
  const periodEnd = eatMidnight(period.end).toISOString();
  const periodStart = eatMidnight(period.start).toISOString();
  const { data: subs, error } = await db
    .from("subscriptions")
    .select("*")
    .neq("status", "pilot")
    .lt("activated_at", periodEnd);
  if (error) throw new Error(`Loading subscriptions failed: ${error.message}`);

  const issued: string[] = [];
  for (const sub of subs ?? []) {
    const { data: existing } = await db
      .from("invoices")
      .select("id")
      .eq("org_id", sub.org_id)
      .eq("period_start", period.start)
      .maybeSingle();
    if (existing) continue;
    const [bandCalls, rescoreBands, freeBands, chargeSetupFee, org] = await Promise.all([
      countByBand(db, "usage_events", { orgId: sub.org_id, free: false, before: periodEnd, uninvoiced: true }),
      countByBand(db, "rescore_events", { orgId: sub.org_id, free: false, before: periodEnd, uninvoiced: true }),
      countByBand(db, "usage_events", { orgId: sub.org_id, free: true, from: periodStart, before: periodEnd }),
      setupFeeDue(db, sub.org_id, sub.billing_period),
      db.from("organizations").select("name, slug").eq("id", sub.org_id).single(),
    ]);
    const amounts = buildInvoice(
      {
        bandCalls,
        rescoreBandCalls: rescoreBands,
        freeCalls: sum(freeBands),
        periodStart: period.start,
        periodEnd: period.end,
        activatedAt: sub.activated_at,
        annual: annualInForce(sub, eatMidnight(period.start)),
        chargeSetupFee,
      },
      pricing.tiers,
      pricing.terms,
    );
    if (amounts.totalUsd <= 0) continue;
    const due = dueDate(now, pricing.dueDays);
    const { data: invoiceId, error: invErr } = await db.rpc("create_invoice", {
      p_invoice: {
        org_id: sub.org_id,
        period_start: period.start,
        period_end: period.end,
        billing_period: sub.billing_period,
        calls: amounts.calls,
        free_calls: amounts.freeCalls,
        price_per_call_usd: amounts.pricePerCallUsd,
        usage_usd: amounts.usageUsd,
        minimum_usd: amounts.minimumUsd,
        minimum_applied: amounts.minimumApplied,
        discount_pct: amounts.discountPct,
        discount_usd: amounts.discountUsd,
        tax_label: amounts.taxLabel,
        tax_pct: amounts.taxPct,
        tax_usd: amounts.taxUsd,
        total_usd: amounts.totalUsd,
        usd_to_tzs: amounts.usdToTzs,
        band_lines: amounts.bandLines.map((l) => ({
          band: l.band,
          calls: l.calls,
          rate_usd: l.rateUsd,
          amount_usd: l.amountUsd,
        })),
        rescore_calls: amounts.rescoreCalls,
        rescore_usd: amounts.rescoreUsd,
        setup_fee_usd: amounts.setupFeeUsd,
        bill_to: {
          name: sub.billing_name,
          email: sub.billing_email,
          tax_id: sub.tax_id,
          address: sub.billing_address,
          org_name: org.data?.name ?? null,
        },
        due_at: due.toISOString(),
      } as Json,
      p_expected_calls: amounts.calls,
    });
    if (invErr || !invoiceId) {
      logger.error("billing.invoice_failed", { tenant_id: sub.org_id, err: invErr?.message });
      continue;
    }
    issued.push(invoiceId);
    const { data: inv } = await db.from("invoices").select("number").eq("id", invoiceId).single();
    if (sub.billing_email && org.data && inv) {
      await sendEmail({
        to: sub.billing_email,
        ...invoiceIssuedEmail({
          orgName: org.data.name,
          number: inv.number,
          total: formatUsd(amounts.totalUsd, { cents: true }),
          due: due.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Dar_es_Salaam" }),
          url: invoiceUrl(org.data.slug, invoiceId),
        }),
      });
    }
    logger.info("billing.invoice_issued", { tenant_id: sub.org_id, invoice_id: invoiceId, total_usd: amounts.totalUsd });
  }
  return { period, issued: issued.length };
}

/** Daily: overdue → past_due → suspended, ended annual terms → monthly. Emails on change. */
export async function refreshBillingStatuses() {
  const db = createAdminClient();
  const { data: subs } = await db.from("subscriptions").select("org_id, status, billing_email").neq("status", "pilot");
  let changed = 0;
  for (const sub of subs ?? []) {
    const { data: next } = await db.rpc("refresh_billing_status", { p_org: sub.org_id });
    if (!next || next === sub.status) continue;
    changed++;
    logger.info("billing.status_changed", { tenant_id: sub.org_id, from: sub.status, to: next });
    if ((next === "past_due" || next === "suspended") && sub.billing_email) {
      const { data: org } = await db.from("organizations").select("name, slug").eq("id", sub.org_id).single();
      if (org)
        await sendEmail({
          to: sub.billing_email,
          ...billingStatusEmail({ orgName: org.name, status: next, url: billingUrl(org.slug) }),
        });
    }
  }
  return { changed };
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export function paymentAmount(invoice: Pick<InvoiceRow, "total_usd" | "usd_to_tzs">, currency: BillingCurrency) {
  return currency === "TZS" ? tzsAmount(Number(invoice.total_usd), Number(invoice.usd_to_tzs)) : Number(invoice.total_usd);
}

export type StartPaymentResult = { ok: true; checkoutUrl: string } | { ok: false; message: string };

/** Creates the payment row and the provider's hosted checkout. Caller has checked the role. */
export async function startPayment(opts: {
  invoiceId: string;
  orgId: string;
  provider: "dpo" | "flutterwave" | "test";
  currency: BillingCurrency;
  userId: string;
}): Promise<StartPaymentResult> {
  const provider = providerFor(opts.provider);
  if (!provider || !provider.currencies.includes(opts.currency))
    return { ok: false, message: "That payment method isn't available." };
  const db = createAdminClient();
  const [{ data: invoice }, { data: org }, { data: sub }] = await Promise.all([
    db.from("invoices").select("*").eq("id", opts.invoiceId).eq("org_id", opts.orgId).maybeSingle(),
    db.from("organizations").select("name, slug").eq("id", opts.orgId).single(),
    db.from("subscriptions").select("billing_name, billing_email").eq("org_id", opts.orgId).single(),
  ]);
  if (!invoice || !org) return { ok: false, message: "Invoice not found." };
  if (invoice.status !== "open") return { ok: false, message: "This invoice is not open for payment." };

  const amount = paymentAmount(invoice, opts.currency);
  const { data: payment, error } = await db
    .from("payments")
    .insert({
      org_id: opts.orgId,
      invoice_id: invoice.id,
      provider: provider.id,
      amount,
      currency: opts.currency,
      created_by: opts.userId,
    })
    .select("id")
    .single();
  if (error || !payment) return { ok: false, message: "Couldn't start the payment. Try again." };

  const returnBase = `${siteUrl()}/api/billing/return?payment=${payment.id}`;
  try {
    const checkout = await provider.createCheckout({
      paymentId: payment.id,
      invoiceNumber: invoice.number,
      amount,
      currency: opts.currency,
      description: `Coops invoice ${invoice.number}`,
      customer: { email: sub?.billing_email ?? "", name: sub?.billing_name ?? org.name },
      returnUrl: returnBase,
      cancelUrl: `${returnBase}&cancelled=1`,
    });
    await db
      .from("payments")
      .update({ provider_ref: checkout.providerRef, checkout_url: checkout.checkoutUrl, raw: checkout.raw as Json })
      .eq("id", payment.id);
    return { ok: true, checkoutUrl: checkout.checkoutUrl };
  } catch (err) {
    logger.error("billing.checkout_failed", { tenant_id: opts.orgId, provider: provider.id, err: String(err) });
    await db
      .from("payments")
      .update({ status: "failed", failure_reason: "The payment provider couldn't start checkout." })
      .eq("id", payment.id);
    return { ok: false, message: "The payment provider couldn't start checkout. Try again or use another method." };
  }
}

/**
 * Asks the provider for a payment's state and records it. Safe to call any number of times, from
 * the return page, webhooks and the reconciliation job: only the provider's answer counts.
 */
export async function verifyPayment(paymentId: string, opts: { cancelledByPayer?: boolean } = {}) {
  const db = createAdminClient();
  const { data: payment } = await db.from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (!payment) return null;
  if (payment.status === "succeeded" || payment.provider === "manual") return payment;
  const provider = providerFor(payment.provider);
  if (!provider) return payment;

  const raw = (payment.raw ?? {}) as Record<string, unknown>;
  let result;
  try {
    result = await provider.verify({
      id: payment.id,
      providerRef: payment.provider_ref,
      amount: Number(payment.amount),
      currency: payment.currency,
      raw,
    });
  } catch (err) {
    logger.warn("billing.verify_failed", {
      payment_id: payment.id,
      provider: payment.provider,
      retryable: err instanceof PaymentProviderError ? err.retryable : true,
      err: String(err),
    });
    await db.from("payments").update({ last_checked_at: new Date().toISOString() }).eq("id", payment.id);
    return payment;
  }
  const merged = { ...raw, ...result.raw } as Json;

  if (result.status === "succeeded") {
    const expected = Number(payment.amount);
    const paidEnough =
      result.currency === payment.currency && Number.isFinite(result.amount) && result.amount + 0.005 >= expected;
    if (!paidEnough) {
      logger.error("billing.amount_mismatch", {
        payment_id: payment.id,
        expected,
        currency: payment.currency,
        got: result.amount,
        got_currency: result.currency,
      });
      await db
        .from("payments")
        .update({
          status: "failed",
          failure_reason: "The amount received didn't match the invoice. We'll be in touch.",
          raw: merged,
          last_checked_at: new Date().toISOString(),
        })
        .eq("id", payment.id);
      return payment;
    }
    const { data: settled, error: settleErr } = await db.rpc("settle_payment", { p_payment: payment.id, p_raw: merged });
    if (settleErr)
      // e.g. the invoice was already settled by another payment: needs a refund by hand
      logger.error("billing.settle_failed", { payment_id: payment.id, err: settleErr.message });
    if (settled) await notifyPaid(payment);
  } else if (result.status === "pending") {
    await db
      .from("payments")
      .update({
        raw: merged,
        last_checked_at: new Date().toISOString(),
        ...(opts.cancelledByPayer ? { status: "cancelled" as const, failure_reason: "You left the checkout page." } : {}),
      })
      .eq("id", payment.id);
  } else {
    await db
      .from("payments")
      .update({ status: result.status, failure_reason: result.reason, raw: merged, last_checked_at: new Date().toISOString() })
      .eq("id", payment.id);
  }
  const { data: fresh } = await db.from("payments").select("*").eq("id", payment.id).single();
  return fresh;
}

async function notifyPaid(payment: PaymentRow) {
  const db = createAdminClient();
  const [{ data: inv }, { data: org }, { data: sub }] = await Promise.all([
    db.from("invoices").select("number").eq("id", payment.invoice_id).single(),
    db.from("organizations").select("name, slug").eq("id", payment.org_id).single(),
    db.from("subscriptions").select("billing_email").eq("org_id", payment.org_id).single(),
  ]);
  logger.info("billing.payment_succeeded", {
    tenant_id: payment.org_id,
    payment_id: payment.id,
    provider: payment.provider,
  });
  if (!inv || !org || !sub?.billing_email) return;
  const amount =
    payment.currency === "TZS"
      ? `TSh ${new Intl.NumberFormat("en-US").format(Number(payment.amount))}`
      : formatUsd(Number(payment.amount), { cents: true });
  await sendEmail({
    to: sub.billing_email,
    ...paymentReceivedEmail({ orgName: org.name, number: inv.number, amount, url: invoiceUrl(org.slug, payment.invoice_id) }),
  });
}

const CHECKOUT_LIFETIME_MS = 48 * 3_600_000;

/** Every 10 minutes: re-check open checkouts; expire ones older than 48 hours. */
export async function reconcilePendingPayments(now = new Date()) {
  const db = createAdminClient();
  const { data: pending } = await db
    .from("payments")
    .select("id, created_at, last_checked_at")
    .in("status", ["pending", "cancelled"])
    .in("provider", ["dpo", "flutterwave"])
    .gte("created_at", new Date(now.getTime() - CHECKOUT_LIFETIME_MS - 86_400_000).toISOString())
    .order("created_at")
    .limit(200);
  let checked = 0;
  let expired = 0;
  for (const p of pending ?? []) {
    const age = now.getTime() - new Date(p.created_at).getTime();
    if (age < 2 * 60_000) continue;
    const fresh = await verifyPayment(p.id);
    checked++;
    if (fresh && fresh.status === "pending" && age > CHECKOUT_LIFETIME_MS) {
      await db
        .from("payments")
        .update({ status: "cancelled", failure_reason: "The checkout expired." })
        .eq("id", p.id)
        .eq("status", "pending");
      expired++;
    }
  }
  return { checked, expired };
}
