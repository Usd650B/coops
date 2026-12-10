import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { billingMonth, eatMidnight, previousBillingMonth } from "@/lib/billing/invoice";
import { billingDate, INVOICE_STATUS_LABEL, periodLabel, SUBSCRIPTION_LABEL, usd } from "@/lib/billing/format";
import { BillingRunButtons, InvoiceAdminForms } from "./billing-admin-forms";

export const metadata = { title: "Billing" };

export default async function AdminBillingPage() {
  await requireSuperAdmin();
  const db = createAdminClient();
  const now = new Date();
  const month = billingMonth(now);
  const from = eatMidnight(month.start).toISOString();
  const [{ data: orgs }, { data: subs }, { data: usage }, { data: invoices }] = await Promise.all([
    db.from("organizations").select("id, name, slug").order("name"),
    db.from("subscriptions").select("*"),
    db.from("usage_events").select("org_id, free").gte("occurred_at", from),
    db.from("invoices").select("*").order("issued_at", { ascending: false }).limit(100),
  ]);
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  const usageBy = new Map<string, { billed: number; free: number }>();
  for (const u of usage ?? []) {
    const e = usageBy.get(u.org_id) ?? { billed: 0, free: 0 };
    if (u.free) e.free++;
    else e.billed++;
    usageBy.set(u.org_id, e);
  }
  const openBy = new Map<string, { count: number; usd: number; overdue: boolean }>();
  for (const i of invoices ?? []) {
    if (i.status !== "open") continue;
    const e = openBy.get(i.org_id) ?? { count: 0, usd: 0, overdue: false };
    e.count++;
    e.usd += Number(i.total_usd);
    e.overdue ||= new Date(i.due_at) < now;
    openBy.set(i.org_id, e);
  }

  return (
    <div className="grid gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="text-muted-foreground mt-1 text-sm">Tenants, usage in {periodLabel(month.start)} and invoices.</p>
      </div>

      <BillingRunButtons periodLabel={periodLabel(previousBillingMonth(now).start)} />

      <section className="bg-card overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-left">
            <tr>
              <th className="px-4 py-2 font-normal">Organization</th>
              <th className="px-4 py-2 font-normal">Status</th>
              <th className="px-4 py-2 font-normal">Billing</th>
              <th className="px-4 py-2 text-right font-normal">Scored this month</th>
              <th className="px-4 py-2 text-right font-normal">Open invoices</th>
            </tr>
          </thead>
          <tbody>
            {(subs ?? []).map((s) => {
              const u = usageBy.get(s.org_id) ?? { billed: 0, free: 0 };
              const open = openBy.get(s.org_id);
              return (
                <tr key={s.org_id} className="border-t">
                  <td className="px-4 py-2 font-medium">{orgName.get(s.org_id) ?? s.org_id}</td>
                  <td className="px-4 py-2">
                    <Badge variant={s.status === "suspended" ? "destructive" : s.status === "active" ? "default" : "secondary"}>
                      {SUBSCRIPTION_LABEL[s.status]}
                    </Badge>
                  </td>
                  <td className="px-4 py-2">
                    {s.status === "pilot" ? "—" : s.billing_period === "annual" ? `Annual to ${s.term_ends_at ? billingDate(s.term_ends_at) : "?"}` : "Monthly"}
                    {s.billing_email && <span className="text-muted-foreground block text-xs">{s.billing_email}</span>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {u.billed.toLocaleString("en")}
                    {u.free > 0 && <span className="text-muted-foreground block text-xs">+ {u.free} free</span>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {open ? (
                      <span className={open.overdue ? "text-destructive" : undefined}>
                        {open.count} · {usd(open.usd)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="grid gap-3">
        <h2 className="font-medium">Invoices</h2>
        {invoices?.length ? (
          <div className="bg-card overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left">
                <tr>
                  <th className="px-4 py-2 font-normal">Invoice</th>
                  <th className="px-4 py-2 font-normal">Organization</th>
                  <th className="px-4 py-2 font-normal">Period</th>
                  <th className="px-4 py-2 text-right font-normal">Total</th>
                  <th className="px-4 py-2 font-normal">Due</th>
                  <th className="px-4 py-2 font-normal">Status</th>
                  <th className="px-4 py-2 font-normal" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const late = i.status === "open" && new Date(i.due_at) < now;
                  return (
                    <tr key={i.id} className="border-t align-top">
                      <td className="px-4 py-2 font-medium">{i.number}</td>
                      <td className="px-4 py-2">{orgName.get(i.org_id) ?? "—"}</td>
                      <td className="px-4 py-2">{periodLabel(i.period_start)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{usd(Number(i.total_usd))}</td>
                      <td className="px-4 py-2">{billingDate(i.due_at)}</td>
                      <td className="px-4 py-2">
                        <Badge variant={late ? "destructive" : i.status === "paid" ? "secondary" : "outline"}>
                          {late ? "Overdue" : INVOICE_STATUS_LABEL[i.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-2">{i.status === "open" && <InvoiceAdminForms invoiceId={i.id} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">No invoices yet.</p>
        )}
      </section>
    </div>
  );
}
