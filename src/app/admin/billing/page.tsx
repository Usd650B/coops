import Link from "next/link";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { Panel } from "@/components/app/panel";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import { AdminHeader, PLAN_TONE, StatusPill } from "@/components/admin/ui";
import {
  billingMonth,
  eatMidnight,
  previousBillingMonth,
} from "@/lib/billing/invoice";
import {
  billingDate,
  INVOICE_STATUS_LABEL,
  periodLabel,
  SUBSCRIPTION_LABEL,
  usd,
} from "@/lib/billing/format";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { BillingRunButtons, InvoiceAdminForms } from "./billing-admin-forms";

export const metadata = { title: "Billing" };

export default async function AdminBillingPage() {
  await requireSuperAdmin();
  const db = createAdminClient();
  const now = new Date();
  const month = billingMonth(now);
  const from = eatMidnight(month.start).toISOString();
  const [{ data: orgs }, { data: subs }, { data: usage }, { data: invoices }] =
    await Promise.all([
      db.from("organizations").select("id, name").order("name"),
      db.from("subscriptions").select("*"),
      db.from("usage_events").select("org_id, free").gte("occurred_at", from),
      db
        .from("invoices")
        .select("*")
        .order("issued_at", { ascending: false })
        .limit(100),
    ]);
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const usageBy = new Map<string, { billed: number; free: number }>();
  for (const u of usage ?? []) {
    const e = usageBy.get(u.org_id) ?? { billed: 0, free: 0 };
    if (u.free) e.free++;
    else e.billed++;
    usageBy.set(u.org_id, e);
  }
  const openBy = new Map<
    string,
    { count: number; usd: number; overdue: boolean }
  >();
  let openUsd = 0;
  let overdueUsd = 0;
  let overdueCount = 0;
  for (const i of invoices ?? []) {
    if (i.status !== "open") continue;
    const late = new Date(i.due_at) < now;
    const e = openBy.get(i.org_id) ?? { count: 0, usd: 0, overdue: false };
    e.count++;
    e.usd += Number(i.total_usd);
    e.overdue ||= late;
    openBy.set(i.org_id, e);
    openUsd += Number(i.total_usd);
    if (late) {
      overdueUsd += Number(i.total_usd);
      overdueCount++;
    }
  }
  const billed = (usage ?? []).filter((u) => !u.free).length;
  const paying = (subs ?? []).filter((s) => s.status !== "pilot").length;
  const sortedSubs = [...(subs ?? [])].sort((a, b) =>
    (orgName.get(a.org_id) ?? "").localeCompare(orgName.get(b.org_id) ?? ""),
  );

  return (
    <>
      <AdminHeader
        title="Billing"
        description={`Plans, usage in ${periodLabel(month.start)} and invoices for every workspace.`}
      />

      <KpiGrid>
        <Kpi
          label="On a paid plan"
          value={paying.toLocaleString("en")}
          caption={`of ${(subs ?? []).length} workspaces`}
        />
        <Kpi
          label={`Billed calls in ${periodLabel(month.start)}`}
          value={billed.toLocaleString("en")}
          caption="Invoiced at the start of next month"
        />
        <Kpi
          label="Unpaid"
          value={usd(openUsd)}
          caption="Across all open invoices"
        />
        <Kpi
          label="Overdue"
          value={usd(overdueUsd)}
          caption={`${overdueCount} ${overdueCount === 1 ? "invoice" : "invoices"} past due`}
          tone={overdueCount ? "alert" : undefined}
        />
      </KpiGrid>

      <Panel
        title="Billing runs"
        description="Run these by hand only when a scheduled run was missed."
      >
        <BillingRunButtons
          periodLabel={periodLabel(previousBillingMonth(now).start)}
        />
      </Panel>

      <section aria-labelledby="plans" className="grid gap-3">
        <h2 id="plans" className="text-[0.9375rem] font-medium">
          Workspaces and plans
        </h2>
        <Table label="Workspaces and plans">
          <THead>
            <tr>
              <TH>Workspace</TH>
              <TH>Plan</TH>
              <TH>Billed</TH>
              <TH align="right">Scored this month</TH>
              <TH align="right">Open invoices</TH>
            </tr>
          </THead>
          <TBody>
            {sortedSubs.map((s) => {
              const u = usageBy.get(s.org_id) ?? { billed: 0, free: 0 };
              const open = openBy.get(s.org_id);
              return (
                <TR key={s.org_id}>
                  <TD>
                    <Link
                      href={`/admin/workspaces/${s.org_id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {orgName.get(s.org_id) ?? "Unknown workspace"}
                    </Link>
                  </TD>
                  <TD>
                    <StatusPill tone={PLAN_TONE[s.status]}>
                      {SUBSCRIPTION_LABEL[s.status]}
                    </StatusPill>
                  </TD>
                  <TD>
                    {s.status === "pilot" ? (
                      <span className="text-muted-foreground">Not yet</span>
                    ) : s.billing_period === "annual" ? (
                      `Annually${s.term_ends_at ? `, to ${billingDate(s.term_ends_at)}` : ""}`
                    ) : (
                      "Monthly"
                    )}
                    {s.billing_email && (
                      <span className="text-muted-foreground block text-xs">
                        {s.billing_email}
                      </span>
                    )}
                  </TD>
                  <TD align="right">
                    {u.billed.toLocaleString("en")}
                    {u.free > 0 && (
                      <span className="text-muted-foreground block text-xs">
                        and {u.free} free
                      </span>
                    )}
                  </TD>
                  <TD align="right">
                    {open ? (
                      <span className={open.overdue ? "text-alert" : undefined}>
                        {usd(open.usd)}
                        <span className="text-muted-foreground block text-xs">
                          {open.count}{" "}
                          {open.count === 1 ? "invoice" : "invoices"}
                          {open.overdue ? ", overdue" : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </section>

      <section aria-labelledby="invoices" className="grid gap-3">
        <div className="grid gap-0.5">
          <h2 id="invoices" className="text-[0.9375rem] font-medium">
            Invoices
          </h2>
          <p className="text-muted-foreground text-sm">
            The latest 100. Mark an invoice paid once the money is in the bank,
            with its reference.
          </p>
        </div>
        {invoices?.length ? (
          <Table label="Invoices">
            <THead>
              <tr>
                <TH>Invoice</TH>
                <TH>Workspace</TH>
                <TH>Period</TH>
                <TH align="right">Total</TH>
                <TH>Due</TH>
                <TH>Status</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {invoices.map((i) => {
                const late = i.status === "open" && new Date(i.due_at) < now;
                return (
                  <TR key={i.id} className="align-top">
                    <TD className="font-medium whitespace-nowrap">
                      {i.number}
                    </TD>
                    <TD>{orgName.get(i.org_id) ?? "Unknown workspace"}</TD>
                    <TD className="whitespace-nowrap">
                      {periodLabel(i.period_start)}
                    </TD>
                    <TD align="right">{usd(Number(i.total_usd))}</TD>
                    <TD className="whitespace-nowrap">
                      {billingDate(i.due_at)}
                    </TD>
                    <TD>
                      <StatusPill
                        tone={
                          late
                            ? "alert"
                            : i.status === "paid"
                              ? "pass"
                              : "neutral"
                        }
                      >
                        {late ? "Overdue" : INVOICE_STATUS_LABEL[i.status]}
                      </StatusPill>
                    </TD>
                    <TD>
                      {i.status === "open" && (
                        <InvoiceAdminForms invoiceId={i.id} />
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        ) : (
          <div className="bg-card text-muted-foreground rounded-xl border px-6 py-10 text-center text-sm">
            No invoices yet. The first ones are issued on the 1st of the month
            after a workspace starts a paid plan.
          </div>
        )}
      </section>
    </>
  );
}
