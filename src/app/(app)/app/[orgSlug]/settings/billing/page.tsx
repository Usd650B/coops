import Link from "next/link";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { annualInForce, billingOverview } from "@/lib/billing/service";
import { nextTier, tzsAmount } from "@/lib/billing/invoice";
import { DURATION_BANDS, formatRate, tierFor, tierLabel } from "@/lib/pricing/calculate";
import { RateTable } from "@/components/pricing/rate-table";
import { billingDate, INVOICE_STATUS_LABEL, periodLabel, SUBSCRIPTION_LABEL, tsh, usd } from "@/lib/billing/format";
import { cn } from "@/lib/utils";
import { ActivateBillingForm, BillingDetailsForm } from "./billing-forms";

export const metadata = { title: "Billing" };

export default async function BillingPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "billing.view"))
    return <p className="text-muted-foreground text-sm">Only owners and admins can see billing.</p>;
  const canManage = can(role, "billing.manage");
  const supabase = await createClient();
  const [overview, { data: invoices }] = await Promise.all([
    billingOverview(supabase, org.id),
    supabase.from("invoices").select("*").eq("org_id", org.id).order("period_start", { ascending: false }).limit(24),
  ]);
  const { pricing, subscription: sub, estimate } = overview;
  if (!sub) return <p className="text-muted-foreground text-sm">Billing isn&apos;t available for this organization.</p>;

  const terms = pricing.terms;
  const free = pricing.freePilotCalls;
  const pilotPct = free ? Math.min(100, Math.round((overview.pilotUsed / free) * 100)) : 100;
  const pilotDone = overview.pilotUsed >= free;
  const hasDetails = !!(sub.billing_name && sub.billing_email);
  const annual = annualInForce(sub);
  const upcoming = nextTier(overview.billedCalls, pricing.tiers);
  const overdue = (invoices ?? []).filter((i) => i.status === "open" && new Date(i.due_at) < new Date());
  const currentTier = tierFor(overview.billedCalls, pricing.tiers);
  const mixTotal = overview.bandMix.reduce((a, b) => a + b, 0);

  return (
    <>
      <SettingsHeader title="Plan and invoices" description="Your plan, this month's usage and past invoices." />
    <div className="grid gap-6">
      {/* Status */}
      <Panel>
        <PanelHeader>
          <div className="flex flex-wrap items-center gap-2">
            <PanelTitle>Plan</PanelTitle>
            <Badge
              variant={sub.status === "suspended" ? "destructive" : sub.status === "active" ? "default" : "secondary"}
            >
              {SUBSCRIPTION_LABEL[sub.status]}
            </Badge>
            {sub.status !== "pilot" && (
              <Badge variant="outline">{annual ? `Annual, ${terms.annualDiscountPct}% off` : "Monthly"}</Badge>
            )}
          </div>
          <PanelDescription>
            {sub.status === "pilot"
              ? `Your first ${free} scored calls are free. No card needed.`
              : annual && sub.term_ends_at
                ? `Billed monthly for scored calls. Annual commitment until ${billingDate(sub.term_ends_at)}, then monthly.`
                : "Billed monthly for the calls Coops scores, at the start of the next month."}
          </PanelDescription>
        </PanelHeader>
        <PanelContent className="grid gap-3">
          {sub.status === "pilot" && (
            <>
              <p className="text-2xl font-semibold tabular-nums">
                {overview.pilotUsed}
                <span className="text-muted-foreground text-base font-normal"> / {free} free calls used</span>
              </p>
              <div
                className="bg-muted h-2 overflow-hidden rounded-full"
                role="progressbar"
                aria-valuenow={pilotPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Free trial calls used"
              >
                <div className={cn("h-full", pilotDone ? "bg-review" : "bg-brand-ink")} style={{ width: `${pilotPct}%` }} />
              </div>
              {pilotDone ? (
                <p className="text-sm" role="status">
                  <strong>New calls aren&apos;t being audited.</strong> They are listed as “Not audited” and their audio
                  is kept for 7 days.{" "}
                  {canManage ? "Set up billing below to continue." : "Ask your organization's owner to set up billing."}
                </p>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Calls that fail to process don&apos;t count. After the free trial, an owner sets up billing to keep auditing.
                </p>
              )}
            </>
          )}
          {sub.status === "past_due" && (
            <p className="text-sm" role="status">
              <strong>An invoice is overdue.</strong> Calls are still being audited. Auditing pauses{" "}
              {sub.past_due_since
                ? `on ${billingDate(new Date(new Date(sub.past_due_since).getTime() + pricing.graceDays * 86_400_000))}`
                : "soon"}{" "}
              if it isn&apos;t paid.
            </p>
          )}
          {sub.status === "suspended" && (
            <p className="text-sm" role="status">
              <strong>Auditing is paused</strong> because an invoice is more than {pricing.graceDays} days overdue. It
              resumes as soon as the invoice is paid.
            </p>
          )}
          {overdue.length > 0 && (
            <p className="text-sm">
              {overdue.map((i) => (
                <Link key={i.id} href={`/app/${org.slug}/settings/billing/invoices/${i.id}`} className="mr-3 underline">
                  Pay {i.number}
                </Link>
              ))}
            </p>
          )}
        </PanelContent>
      </Panel>

      {/* Usage meter */}
      {estimate ? (
        <Panel>
          <PanelHeader>
            <PanelTitle>{periodLabel(overview.month.start)} so far</PanelTitle>
            <PanelDescription>An estimate. The invoice is issued on the 1st and counts every call scored this month.</PanelDescription>
          </PanelHeader>
          <PanelContent className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat
                label="Scored calls"
                value={overview.billedCalls.toLocaleString("en")}
                note={
                  [
                    overview.freeCallsThisMonth ? `+ ${overview.freeCallsThisMonth} free trial calls` : "",
                    overview.rescoresThisMonth ? `${overview.rescoresThisMonth} re-scored` : "",
                  ]
                    .filter(Boolean)
                    .join(", ") || undefined
                }
              />
              <Stat
                label="Volume tier"
                value={tierLabel(currentTier)}
                note={upcoming ? `${upcoming.callsToGo.toLocaleString("en")} more calls for lower rates` : "Lowest rates"}
              />
              <Stat label="Estimated total" value={usd(estimate.totalUsd)} note={`≈ ${tsh(estimate.totalTzs)}`} />
            </div>
            {mixTotal > 0 && (
              <div className="grid gap-2">
                <p className="text-muted-foreground text-xs">Call length this month</p>
                <ul className="flex flex-wrap gap-2" aria-label="Scored calls by length">
                  {DURATION_BANDS.map((b, i) => (
                    <li key={b.label} className="bg-muted rounded-md px-2.5 py-1 text-xs tabular-nums">
                      {b.short} <span className="font-semibold">{(overview.bandMix[i] ?? 0).toLocaleString("en")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <dl className="grid max-w-md gap-1 text-sm">
              {estimate.bandLines.map((l) => (
                <Line
                  key={l.band}
                  label={`${DURATION_BANDS[l.band]?.label ?? ""} (${l.calls.toLocaleString("en")} × ${formatRate(l.rateUsd)})`}
                  value={usd(l.amountUsd)}
                />
              ))}
              {estimate.rescoreCalls > 0 && (
                <Line
                  label={`Re-scores (${estimate.rescoreCalls.toLocaleString("en")} at ${terms.rescoreRatePct}% of the rate)`}
                  value={usd(estimate.rescoreUsd)}
                />
              )}
              {estimate.discountUsd > 0 && <Line label={`Annual discount (${estimate.discountPct}%)`} value={`− ${usd(estimate.discountUsd)}`} />}
              {estimate.minimumApplied && <Line label="Raised to the monthly minimum" value={usd(estimate.minimumUsd)} />}
              {estimate.setupFeeUsd > 0 && <Line label="Setup fee (one time)" value={usd(estimate.setupFeeUsd)} />}
              {estimate.taxUsd > 0 && <Line label={`${estimate.taxLabel} (${estimate.taxPct}%)`} value={usd(estimate.taxUsd)} />}
              <Line label="Total" value={usd(estimate.totalUsd)} strong />
            </dl>
          </PanelContent>
        </Panel>
      ) : (
        <Panel>
          <PanelHeader>
            <PanelTitle>Pricing after the free trial</PanelTitle>
            <PanelDescription>
              Each scored call is priced by the month&apos;s volume and the call&apos;s length. Minimum{" "}
              {usd(terms.monthlyMinimumUsd)} a month (≈ {tsh(tzsAmount(terms.monthlyMinimumUsd, terms.usdToTzs))}),
              prorated in the first month. Monthly plans pay a one-time setup fee of {usd(terms.setupFeeUsd)}; annual
              plans pay no setup fee and get {terms.annualDiscountPct}% off every rate. Scoring a call again costs{" "}
              {terms.rescoreRatePct}% of its rate. Audio is kept for {pricing.audioRetentionDays} days.
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <RateTable tiers={pricing.tiers} enterpriseFromCalls={pricing.enterpriseFromCalls} />
          </PanelContent>
        </Panel>
      )}

      {/* Details */}
      <Panel>
        <PanelHeader>
          <PanelTitle>Billing details</PanelTitle>
          <PanelDescription>Shown on invoices. Invoices and receipts go to the invoice email.</PanelDescription>
        </PanelHeader>
        <PanelContent>
          {canManage ? (
            <BillingDetailsForm
              orgId={org.id}
              initial={{
                billingName: sub.billing_name ?? org.name,
                billingEmail: sub.billing_email ?? "",
                taxId: sub.tax_id ?? "",
                billingAddress: sub.billing_address ?? "",
                preferredCurrency: sub.preferred_currency,
              }}
            />
          ) : (
            <dl className="grid gap-1 text-sm">
              <Line label="Name" value={sub.billing_name ?? "Not set"} />
              <Line label="Email" value={sub.billing_email ?? "Not set"} />
              <Line label="Tax ID" value={sub.tax_id ?? "—"} />
              <p className="text-muted-foreground mt-2">Only the owner can change billing.</p>
            </dl>
          )}
        </PanelContent>
      </Panel>

      {/* Activation */}
      {canManage && (sub.status === "pilot" || !annual) && (
        <Panel>
          <PanelHeader>
            <PanelTitle>{sub.status === "pilot" ? "Set up billing" : "Commit for a year"}</PanelTitle>
            <PanelDescription>
              {sub.status === "pilot"
                ? "Keep auditing after the free trial. No card is stored: each month's invoice is paid by card or mobile money through DPO Pay or Flutterwave."
                : `Save ${terms.annualDiscountPct}% on every monthly invoice for the next 12 months.`}
            </PanelDescription>
          </PanelHeader>
          <PanelContent>
            <ActivateBillingForm
              orgId={org.id}
              mode={sub.status === "pilot" ? "start" : "annual"}
              monthlyNote={`Pay each month for the calls scored. Minimum ${usd(terms.monthlyMinimumUsd)} a month.`}
              annualNote={`${terms.annualDiscountPct}% off every invoice for 12 months, still billed monthly. The minimum applies each month of the year.`}
              disabledReason={hasDetails ? undefined : "Save the name and email for invoices first."}
            />
          </PanelContent>
        </Panel>
      )}

      {/* Invoices */}
      <Panel>
        <PanelHeader>
          <PanelTitle>Invoices</PanelTitle>
        </PanelHeader>
        <PanelContent>
          {invoices?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-left">
                  <tr>
                    <th className="py-2 pr-4 font-normal">Invoice</th>
                    <th className="py-2 pr-4 font-normal">Period</th>
                    <th className="py-2 pr-4 text-right font-normal">Calls</th>
                    <th className="py-2 pr-4 text-right font-normal">Total</th>
                    <th className="py-2 pr-4 font-normal">Due</th>
                    <th className="py-2 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((i) => {
                    const late = i.status === "open" && new Date(i.due_at) < new Date();
                    return (
                      <tr key={i.id} className="border-t">
                        <td className="py-2 pr-4">
                          <Link href={`/app/${org.slug}/settings/billing/invoices/${i.id}`} className="font-medium underline-offset-4 hover:underline">
                            {i.number}
                          </Link>
                        </td>
                        <td className="py-2 pr-4">{periodLabel(i.period_start)}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{i.calls.toLocaleString("en")}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{usd(Number(i.total_usd))}</td>
                        <td className="py-2 pr-4">{billingDate(i.due_at)}</td>
                        <td className="py-2">
                          <Badge variant={late ? "destructive" : i.status === "paid" ? "secondary" : "outline"}>
                            {late ? "Overdue" : INVOICE_STATUS_LABEL[i.status]}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              No invoices yet. {sub.status === "pilot" ? "Trial calls are free." : "The first one is issued on the 1st of next month."}
            </p>
          )}
        </PanelContent>
      </Panel>
    </div>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      {note && <span className="text-muted-foreground text-xs">{note}</span>}
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-6", strong && "border-t pt-1 font-semibold")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
