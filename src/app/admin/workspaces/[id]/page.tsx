import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { Panel } from "@/components/app/panel";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import {
  AdminHeader,
  FactGrid,
  PLAN_TONE,
  StatusPill,
  adminDate,
  countryName,
  volumeLabel,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { billingMonth, eatMidnight } from "@/lib/billing/invoice";
import {
  INVOICE_STATUS_LABEL,
  SUBSCRIPTION_LABEL,
  billingDate,
  periodLabel,
  usd,
} from "@/lib/billing/format";
import { ROLE_LABELS } from "@/lib/orgs/roles";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  callSourceLabel,
  industryLabel,
  languageLabels,
  primaryGoalLabel,
  qaCoverageLabel,
} from "@/lib/validation/org";

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Workspace" };
  const { data } = await createAdminClient()
    .from("organizations")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  return { title: data?.name ?? "Workspace" };
}

/** One customer workspace: what they told us, who is in it, and where billing stands. */
export default async function AdminWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = createAdminClient();
  const now = new Date();
  const month = billingMonth(now);
  const [orgRes, membersRes, subRes, usageRes, invoicesRes, callsRes] =
    await Promise.all([
      db.from("organizations").select("*").eq("id", id).maybeSingle(),
      db
        .from("org_members")
        .select("user_id, role, created_at")
        .eq("org_id", id)
        .order("created_at"),
      db.from("subscriptions").select("*").eq("org_id", id).maybeSingle(),
      db
        .from("usage_events")
        .select("free")
        .eq("org_id", id)
        .gte("occurred_at", eatMidnight(month.start).toISOString()),
      db
        .from("invoices")
        .select("id, number, period_start, total_usd, due_at, status")
        .eq("org_id", id)
        .order("issued_at", { ascending: false })
        .limit(12),
      db
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", id),
    ]);
  const org = orgRes.data;
  if (!org) notFound();

  const members = membersRes.data ?? [];
  const { data: people } = members.length
    ? await db
        .from("profiles")
        .select("id, full_name, email")
        .in(
          "id",
          members.map((m) => m.user_id),
        )
    : { data: [] };
  const person = new Map((people ?? []).map((p) => [p.id, p]));
  const ownerMember = members.find((m) => m.role === "owner");
  const owner = ownerMember ? person.get(ownerMember.user_id) : undefined;
  const sub = subRes.data;
  const status = sub?.status ?? "pilot";
  const usage = usageRes.data ?? [];
  const free = usage.filter((u) => u.free).length;
  const invoices = invoicesRes.data ?? [];
  const openUsd = invoices
    .filter((i) => i.status === "open")
    .reduce((n, i) => n + Number(i.total_usd), 0);

  const count = (n: number | null) =>
    n == null ? null : n.toLocaleString("en");

  return (
    <>
      <AdminHeader
        back={
          <Link
            href="/admin/workspaces"
            className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm"
          >
            <ArrowLeft className="size-3.5" />
            Workspaces
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {org.name}
            <StatusPill tone={PLAN_TONE[status]} className="font-sans">
              {SUBSCRIPTION_LABEL[status]}
            </StatusPill>
          </span>
        }
        description={`Created ${adminDate(org.created_at)}${org.onboarded_at ? `, onboarding answered ${adminDate(org.onboarded_at)}` : ", no onboarding answers yet"}.`}
        actions={
          owner && (
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${owner.email}`}>
                <Mail className="size-4" />
                Email the owner
              </a>
            </Button>
          )
        }
      />

      <KpiGrid>
        <Kpi
          label="Calls uploaded"
          value={(callsRes.count ?? 0).toLocaleString("en")}
          caption="Since the workspace was created"
        />
        <Kpi
          label={`Scored in ${periodLabel(month.start)}`}
          value={usage.length.toLocaleString("en")}
          caption={`${usage.length - free} billed, ${free} free`}
        />
        <Kpi
          label="Team"
          value={members.length.toLocaleString("en")}
          caption={
            members.length === 1 ? "Person with access" : "People with access"
          }
        />
        <Kpi
          label="Unpaid"
          value={usd(openUsd)}
          caption={
            sub?.past_due_since
              ? `Overdue since ${adminDate(sub.past_due_since)}`
              : "Across open invoices"
          }
          tone={sub?.past_due_since ? "alert" : undefined}
        />
      </KpiGrid>

      <Panel
        title="Onboarding answers"
        description="What the owner told us while setting up the workspace."
      >
        <FactGrid
          facts={[
            ["Company", org.name],
            ["Industry", industryLabel(org.industry)],
            ["Country", countryName(org.country)],
            ["Owner's role", org.contact_role],
            ["Agents taking calls", count(org.agent_count)],
            ["QA analysts", count(org.qa_analyst_count)],
            ["Supervisors and team leads", count(org.supervisor_count)],
            ["Recorded calls a month", volumeLabel(org.expected_monthly_calls)],
            [
              "Languages",
              languageLabels(org.call_languages).join(", ") || null,
            ],
            ["Recordings come from", callSourceLabel(org.call_source)],
            ["Reviewed by hand today", qaCoverageLabel(org.qa_coverage)],
            ["Wants first", primaryGoalLabel(org.primary_goal)],
          ]}
        />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Team" description="Everyone who can sign in to it.">
          {members.length === 0 ? (
            <p className="text-muted-foreground text-sm">No members.</p>
          ) : (
            <ul className="-mx-5 -mb-5 divide-y border-t">
              {members.map((m) => {
                const p = person.get(m.user_id);
                return (
                  <li
                    key={m.user_id}
                    className="flex items-center gap-3 px-5 py-3 text-sm"
                  >
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate font-medium">
                        {p?.full_name || p?.email || "Unknown person"}
                      </span>
                      {p?.email && (
                        <a
                          href={`mailto:${p.email}`}
                          className="text-muted-foreground hover:text-foreground truncate text-xs"
                        >
                          {p.email}
                        </a>
                      )}
                    </span>
                    <span className="text-muted-foreground text-xs whitespace-nowrap">
                      {m.role === "owner" ? "Owner" : ROLE_LABELS[m.role]}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Billing" description="Plan, contact and settings.">
          <FactGrid
            className="lg:grid-cols-2"
            facts={[
              ["Plan", SUBSCRIPTION_LABEL[status]],
              [
                "Billed",
                status === "pilot"
                  ? null
                  : sub?.billing_period === "annual"
                    ? `Annually${sub.term_ends_at ? `, to ${billingDate(sub.term_ends_at)}` : ""}`
                    : "Monthly",
              ],
              ["Invoice name", sub?.billing_name ?? null],
              ["Invoice email", sub?.billing_email ?? null],
              ["Currency", sub?.preferred_currency ?? null],
              [
                "Call audio kept for",
                org.retention_days_audio
                  ? `${org.retention_days_audio} days`
                  : "Until deleted",
              ],
            ]}
          />
        </Panel>
      </div>

      <section aria-labelledby="invoices" className="grid gap-3">
        <h2 id="invoices" className="text-[0.9375rem] font-medium">
          Invoices
        </h2>
        {invoices.length === 0 ? (
          <p className="text-muted-foreground text-sm">No invoices yet.</p>
        ) : (
          <Table label="Invoices">
            <THead>
              <tr>
                <TH>Invoice</TH>
                <TH>Period</TH>
                <TH align="right">Total</TH>
                <TH>Due</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <TBody>
              {invoices.map((i) => {
                const late = i.status === "open" && new Date(i.due_at) < now;
                return (
                  <TR key={i.id}>
                    <TD className="font-medium">{i.number}</TD>
                    <TD>{periodLabel(i.period_start)}</TD>
                    <TD align="right">{usd(Number(i.total_usd))}</TD>
                    <TD>{billingDate(i.due_at)}</TD>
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
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </section>
    </>
  );
}
