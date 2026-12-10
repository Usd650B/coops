import type { InvoiceStatus, SubscriptionStatus } from "@/lib/supabase/database.types";

const TZ = "Africa/Dar_es_Salaam";

export const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** Exact shillings, as charged. */
export const tsh = (n: number) => `TSh ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(n))}`;

export const money = (amount: number, currency: string) => (currency === "TZS" ? tsh(amount) : usd(amount));

export const billingDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });

/** "December 2026" for a period that starts on 2026-12-01. */
export const periodLabel = (start: string) =>
  new Date(`${start}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export const SUBSCRIPTION_LABEL: Record<SubscriptionStatus, string> = {
  pilot: "Free pilot",
  active: "Active",
  past_due: "Payment overdue",
  suspended: "Auditing paused",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  open: "Open",
  paid: "Paid",
  void: "Void",
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for the provider",
  succeeded: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const PROVIDER_LABEL: Record<string, string> = {
  dpo: "DPO Pay",
  flutterwave: "Flutterwave",
  manual: "Bank transfer",
  test: "Test payment",
};
