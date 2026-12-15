import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { availableProviders } from "@/lib/billing/providers";
import { paymentAmount } from "@/lib/billing/service";
import {
  billingDate,
  INVOICE_STATUS_LABEL,
  money,
  PAYMENT_STATUS_LABEL,
  periodLabel,
  PROVIDER_LABEL,
  tsh,
  usd,
} from "@/lib/billing/format";
import { DURATION_BANDS, formatRate } from "@/lib/pricing/calculate";
import { cn } from "@/lib/utils";
import { PayInvoiceForm } from "../../billing-forms";
import { PrintButton } from "./print-button";

export const metadata = { title: "Invoice" };

const RETURN_NOTICE: Record<string, { text: string; tone: "ok" | "warn" }> = {
  succeeded: { text: "Payment received. Thank you.", tone: "ok" },
  pending: {
    text: "We're waiting for the payment provider to confirm. This page updates when it does; mobile-money payments can take a few minutes.",
    tone: "warn",
  },
  cancelled: { text: "The payment was cancelled. Nothing was charged.", tone: "warn" },
  failed: { text: "The payment didn't go through. Try again or use another method.", tone: "warn" },
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; invoiceId: string }>;
  searchParams: Promise<{ payment?: string }>;
}) {
  const [{ orgSlug, invoiceId }, sp] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(invoiceId).success) notFound();
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "billing.view")) notFound();
  const supabase = await createClient();
  const [{ data: invoice }, { data: payments }, { data: sub }] = await Promise.all([
    supabase.from("invoices").select("*").eq("id", invoiceId).eq("org_id", org.id).maybeSingle(),
    supabase.from("payments").select("*").eq("invoice_id", invoiceId).order("created_at", { ascending: false }),
    supabase.from("subscriptions").select("preferred_currency").eq("org_id", org.id).maybeSingle(),
  ]);
  if (!invoice) notFound();

  const billTo = (invoice.bill_to ?? {}) as Record<string, string | null>;
  const bandLines = (Array.isArray(invoice.band_lines) ? invoice.band_lines : []) as {
    band: number;
    calls: number;
    rate_usd: number;
    amount_usd: number;
  }[];
  const total = Number(invoice.total_usd);
  const totalTzs = paymentAmount(invoice, "TZS");
  const late = invoice.status === "open" && new Date(invoice.due_at) < new Date();
  const notice = sp.payment ? RETURN_NOTICE[sp.payment] : undefined;
  const canPay = invoice.status === "open" && can(role, "billing.manage");
  const providers = canPay ? availableProviders().map((p) => ({ id: p.id, label: p.label })) : [];
  const pendingPayment = payments?.find((p) => p.status === "pending");

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/app/${org.slug}/settings/billing`} className="text-muted-foreground text-sm hover:underline">
          ← Billing
        </Link>
        <PrintButton />
      </div>

      {notice && (
        <p
          role="status"
          className={cn(
            "rounded-lg border p-3 text-sm print:hidden",
            notice.tone === "ok" ? "border-pass bg-pass-soft" : "border-review bg-review-soft",
          )}
        >
          {notice.text}
        </p>
      )}

      <Card className="print:border-0 print:shadow-none">
        <CardContent className="grid gap-8 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="grid gap-1">
              <span className="text-xl font-semibold">Coops</span>
              <span className="text-muted-foreground text-sm">AI quality assurance for contact centers</span>
            </div>
            <div className="grid gap-1 text-right">
              <span className="text-muted-foreground text-xs tracking-wide uppercase">Invoice</span>
              <span className="text-lg font-semibold">{invoice.number}</span>
              <Badge variant={late ? "destructive" : invoice.status === "paid" ? "secondary" : "outline"} className="justify-self-end">
                {late ? "Overdue" : INVOICE_STATUS_LABEL[invoice.status]}
              </Badge>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="grid gap-0.5 text-sm">
              <span className="text-muted-foreground text-xs tracking-wide uppercase">Bill to</span>
              <span className="font-medium">{billTo.name ?? billTo.org_name ?? org.name}</span>
              {billTo.address && <span className="whitespace-pre-line">{billTo.address}</span>}
              {billTo.tax_id && <span>TIN {billTo.tax_id}</span>}
              {billTo.email && <span>{billTo.email}</span>}
            </div>
            <dl className="grid content-start gap-1 text-sm sm:justify-self-end">
              <Row label="Period" value={periodLabel(invoice.period_start)} />
              <Row label="Issued" value={billingDate(invoice.issued_at)} />
              <Row label="Due" value={billingDate(invoice.due_at)} />
              {invoice.paid_at && <Row label="Paid" value={billingDate(invoice.paid_at)} />}
            </dl>
          </div>

          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left">
              <tr>
                <th className="py-2 font-normal">Description</th>
                <th className="py-2 text-right font-normal">Amount (USD)</th>
              </tr>
            </thead>
            <tbody>
              {bandLines.length > 0 ? (
                bandLines.map((l, i) => (
                  <tr key={l.band} className="border-b">
                    <td className="py-2">
                      Scored calls, {DURATION_BANDS[l.band]?.label ?? "any length"}: {l.calls.toLocaleString("en")} ×{" "}
                      {formatRate(l.rate_usd)}
                      {i === 0 && invoice.free_calls > 0 && (
                        <span className="text-muted-foreground block text-xs">
                          Plus {invoice.free_calls} free trial calls, not charged
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums">{usd(l.amount_usd)}</td>
                  </tr>
                ))
              ) : (
                <tr className="border-b">
                  <td className="py-2">
                    Scored calls: {invoice.calls.toLocaleString("en")} × {usd(Number(invoice.price_per_call_usd))}
                    {invoice.free_calls > 0 && (
                      <span className="text-muted-foreground block text-xs">
                        Plus {invoice.free_calls} free trial calls, not charged
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">{usd(Number(invoice.usage_usd))}</td>
                </tr>
              )}
              {invoice.rescore_calls > 0 && (
                <tr className="border-b">
                  <td className="py-2">
                    Calls scored again: {invoice.rescore_calls.toLocaleString("en")}
                    <span className="text-muted-foreground block text-xs">Charged at a reduced share of each call&apos;s rate</span>
                  </td>
                  <td className="py-2 text-right tabular-nums">{usd(Number(invoice.rescore_usd))}</td>
                </tr>
              )}
              {Number(invoice.discount_usd) > 0 && (
                <tr className="border-b">
                  <td className="py-2">Annual commitment discount ({Number(invoice.discount_pct)}%)</td>
                  <td className="py-2 text-right tabular-nums">− {usd(Number(invoice.discount_usd))}</td>
                </tr>
              )}
              {invoice.minimum_applied && (
                <tr className="border-b">
                  <td className="py-2">
                    Monthly minimum
                    <span className="text-muted-foreground block text-xs">Charged instead of usage, which was below it</span>
                  </td>
                  <td className="py-2 text-right tabular-nums">{usd(Number(invoice.minimum_usd))}</td>
                </tr>
              )}
              {Number(invoice.setup_fee_usd) > 0 && (
                <tr className="border-b">
                  <td className="py-2">
                    Setup fee
                    <span className="text-muted-foreground block text-xs">One time, on the first monthly invoice</span>
                  </td>
                  <td className="py-2 text-right tabular-nums">{usd(Number(invoice.setup_fee_usd))}</td>
                </tr>
              )}
              {Number(invoice.tax_usd) > 0 && (
                <tr className="border-b">
                  <td className="py-2">
                    {invoice.tax_label} ({Number(invoice.tax_pct)}%)
                  </td>
                  <td className="py-2 text-right tabular-nums">{usd(Number(invoice.tax_usd))}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="pt-3 font-semibold">Total due</td>
                <td className="pt-3 text-right text-base font-semibold tabular-nums">{usd(total)}</td>
              </tr>
              <tr>
                <td className="text-muted-foreground pt-1 text-xs">
                  In Tanzanian shillings, at {Number(invoice.usd_to_tzs).toLocaleString("en")} TSh per US dollar
                </td>
                <td className="text-muted-foreground pt-1 text-right text-xs tabular-nums">{tsh(totalTzs)}</td>
              </tr>
            </tfoot>
          </table>
          {invoice.status === "void" && (
            <p className="text-sm">This invoice was voided{invoice.void_reason ? `: ${invoice.void_reason}` : "."}</p>
          )}
        </CardContent>
      </Card>

      {canPay && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle>Pay this invoice</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {pendingPayment && (
              <p className="text-muted-foreground text-sm">
                A {PROVIDER_LABEL[pendingPayment.provider]} payment started {billingDate(pendingPayment.created_at)} is
                still waiting for confirmation. If you completed it, there&apos;s no need to pay again.
              </p>
            )}
            <PayInvoiceForm
              orgId={org.id}
              invoiceId={invoice.id}
              providers={providers}
              amounts={{ USD: usd(total), TZS: tsh(totalTzs) }}
              defaultCurrency={sub?.preferred_currency ?? "USD"}
            />
          </CardContent>
        </Card>
      )}

      {!!payments?.length && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle>Payment attempts</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-t first:border-t-0">
                    <td className="py-2 pr-4">{billingDate(p.created_at)}</td>
                    <td className="py-2 pr-4">{PROVIDER_LABEL[p.provider] ?? p.provider}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{money(Number(p.amount), p.currency)}</td>
                    <td className="py-2">
                      {PAYMENT_STATUS_LABEL[p.status]}
                      {p.failure_reason && <span className="text-muted-foreground block text-xs">{p.failure_reason}</span>}
                      {p.note && <span className="text-muted-foreground block text-xs">{p.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-6">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
