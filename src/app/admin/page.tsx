import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { Panel } from "@/components/app/panel";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import {
  AdminHeader,
  PLAN_TONE,
  StatusPill,
  countryName,
  daysAgo,
} from "@/components/admin/ui";
import { billingMonth, eatMidnight } from "@/lib/billing/invoice";
import { SUBSCRIPTION_LABEL, periodLabel, usd } from "@/lib/billing/format";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { industryLabel } from "@/lib/validation/org";

export const metadata = { title: "Overview" };

const DAY = 86_400_000;
const WEEKS = 12;

/** The first page an admin sees: headline numbers, what needs a person today, and growth. */
export default async function AdminOverviewPage() {
  await requireSuperAdmin();
  const db = createAdminClient();
  const now = new Date();
  const month = billingMonth(now);
  const monthStart = eatMidnight(month.start).toISOString();
  const since = new Date(now.getTime() - WEEKS * 7 * DAY).toISOString();

  const [orgsRes, subsRes, usageRes, openRes, enquiriesRes, pricingRes] =
    await Promise.all([
      db
        .from("organizations")
        .select("id, name, slug, industry, country, created_at, onboarded_at")
        .order("created_at", { ascending: false }),
      db.from("subscriptions").select("org_id, status"),
      db.from("usage_events").select("free").gte("occurred_at", monthStart),
      db.from("invoices").select("total_usd, due_at").eq("status", "open"),
      db
        .from("demo_requests")
        .select("id, name, company, created_at")
        .eq("status", "new")
        .order("created_at", { ascending: false }),
      db.from("pricing_settings").select("is_draft").eq("id", true).single(),
    ]);

  const orgs = orgsRes.data ?? [];
  const plan = new Map((subsRes.data ?? []).map((s) => [s.org_id, s.status]));
  const usage = usageRes.data ?? [];
  const free = usage.filter((u) => u.free).length;
  const open = openRes.data ?? [];
  const overdue = open.filter((i) => new Date(i.due_at) < now);
  const openUsd = open.reduce((n, i) => n + Number(i.total_usd), 0);
  const overdueUsd = overdue.reduce((n, i) => n + Number(i.total_usd), 0);
  const enquiries = enquiriesRes.data ?? [];
  const newThisWeek = orgs.filter(
    (o) => now.getTime() - new Date(o.created_at).getTime() < 7 * DAY,
  ).length;
  const paused = [...plan.values()].filter((s) => s === "suspended").length;
  const pastDue = [...plan.values()].filter((s) => s === "past_due").length;
  const noAnswers = orgs.filter(
    (o) =>
      !o.onboarded_at &&
      now.getTime() - new Date(o.created_at).getTime() > 2 * DAY,
  ).length;

  // Sign-ups per week, oldest first; the last bar is the seven days up to now.
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const end = now.getTime() - (WEEKS - 1 - i) * 7 * DAY;
    return { end, start: end - 7 * DAY, count: 0 };
  });
  for (const o of orgs) {
    const t = new Date(o.created_at).getTime();
    if (t < new Date(since).getTime()) continue;
    const w = weeks.find((x) => t > x.start && t <= x.end);
    if (w) w.count++;
  }
  const peak = Math.max(1, ...weeks.map((w) => w.count));
  const weekLabel = (ms: number) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(
      new Date(ms),
    );

  const attention: { label: string; detail: string; href: string }[] = [];
  if (overdue.length)
    attention.push({
      label: `${overdue.length} overdue ${overdue.length === 1 ? "invoice" : "invoices"}`,
      detail: `${usd(overdueUsd)} past its due date`,
      href: "/admin/billing",
    });
  if (enquiries.length)
    attention.push({
      label: `${enquiries.length} new ${enquiries.length === 1 ? "enquiry" : "enquiries"}`,
      detail: "Waiting for a first reply",
      href: "/admin/demo-requests?status=new",
    });
  if (paused + pastDue)
    attention.push({
      label: `${paused + pastDue} ${paused + pastDue === 1 ? "workspace" : "workspaces"} behind on payment`,
      detail: [
        pastDue && `${pastDue} overdue`,
        paused && `${paused} with auditing paused`,
      ]
        .filter(Boolean)
        .join(", "),
      href: "/admin/billing",
    });
  if (noAnswers)
    attention.push({
      label: `${noAnswers} ${noAnswers === 1 ? "workspace" : "workspaces"} without onboarding answers`,
      detail: "Created more than two days ago",
      href: "/admin/workspaces?show=no-answers",
    });
  if (pricingRes.data?.is_draft)
    attention.push({
      label: "Pricing is still a draft",
      detail: "The landing page shows a draft notice until it is saved",
      href: "/admin/pricing",
    });

  return (
    <>
      <AdminHeader
        title="Overview"
        description="How Coops is doing across every customer, and what needs you today."
      />

      <KpiGrid>
        <Kpi
          label="Workspaces"
          value={orgs.length.toLocaleString("en")}
          caption={`${newThisWeek} new in the last 7 days`}
          href="/admin/workspaces"
        />
        <Kpi
          label={`Calls scored in ${periodLabel(month.start)}`}
          value={usage.length.toLocaleString("en")}
          caption={`${(usage.length - free).toLocaleString("en")} billed, ${free.toLocaleString("en")} free`}
        />
        <Kpi
          label="Unpaid invoices"
          value={usd(openUsd)}
          caption={
            overdue.length
              ? `${usd(overdueUsd)} overdue`
              : `${open.length} open, none overdue`
          }
          tone={overdue.length ? "alert" : undefined}
          href="/admin/billing"
        />
        <Kpi
          label="New enquiries"
          value={enquiries.length.toLocaleString("en")}
          caption="Waiting for a reply"
          tone={enquiries.length ? "review" : undefined}
          href="/admin/demo-requests?status=new"
        />
      </KpiGrid>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel
          title="Needs attention"
          description="Things a person should act on."
        >
          {attention.length === 0 ? (
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <CircleCheck className="text-pass size-4" />
              Nothing needs you right now.
            </p>
          ) : (
            <ul className="-mx-5 -mb-5 divide-y border-t">
              {attention.map((a) => (
                <li key={a.label}>
                  <Link
                    href={a.href}
                    className="hover:bg-muted/40 group flex items-center gap-3 px-5 py-3"
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="text-sm font-medium">{a.label}</span>
                      <span className="text-muted-foreground text-xs">
                        {a.detail}
                      </span>
                    </span>
                    <ArrowRight className="text-muted-foreground group-hover:text-foreground size-4 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="New workspaces"
          description={`Sign-ups per week over the last ${WEEKS} weeks.`}
        >
          <div
            className="flex h-40 items-end gap-1.5"
            role="img"
            aria-label={`Sign-ups per week: ${weeks.map((w) => `${w.count} in the week to ${weekLabel(w.end)}`).join(", ")}.`}
          >
            {weeks.map((w, i) => (
              <div
                key={w.end}
                className="group relative flex h-full flex-1 flex-col justify-end"
              >
                <span className="text-muted-foreground mb-1 text-center text-[11px] tabular-nums opacity-0 group-hover:opacity-100">
                  {w.count}
                </span>
                <div
                  className={
                    i === weeks.length - 1
                      ? "bg-brand rounded-sm"
                      : "bg-brand/25 group-hover:bg-brand/45 rounded-sm"
                  }
                  style={{
                    height: w.count ? `${(w.count / peak) * 100}%` : "2px",
                  }}
                />
              </div>
            ))}
          </div>
          <div className="text-muted-foreground flex justify-between text-xs">
            <span>Week to {weekLabel(weeks[0]!.end)}</span>
            <span>This week, {newThisWeek}</span>
          </div>
        </Panel>
      </div>

      <section aria-labelledby="newest" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="newest" className="text-[0.9375rem] font-medium">
            Newest workspaces
          </h2>
          <Link
            href="/admin/workspaces"
            className="text-brand-ink text-sm underline-offset-2 hover:underline"
          >
            See all {orgs.length}
          </Link>
        </div>
        {orgs.length === 0 ? (
          <p className="text-muted-foreground text-sm">No workspaces yet.</p>
        ) : (
          <Table label="Newest workspaces">
            <THead>
              <tr>
                <TH>Workspace</TH>
                <TH>Industry</TH>
                <TH>Country</TH>
                <TH>Plan</TH>
                <TH>Onboarding</TH>
                <TH align="right">Created</TH>
              </tr>
            </THead>
            <TBody>
              {orgs.slice(0, 6).map((o) => {
                const status = plan.get(o.id) ?? "pilot";
                return (
                  <TR key={o.id}>
                    <TD>
                      <Link
                        href={`/admin/workspaces/${o.id}`}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {o.name}
                      </Link>
                    </TD>
                    <TD>{industryLabel(o.industry) ?? "Not given"}</TD>
                    <TD>{countryName(o.country)}</TD>
                    <TD>
                      <StatusPill tone={PLAN_TONE[status]}>
                        {SUBSCRIPTION_LABEL[status]}
                      </StatusPill>
                    </TD>
                    <TD>
                      {o.onboarded_at ? (
                        <StatusPill tone="pass">Answered</StatusPill>
                      ) : (
                        <StatusPill tone="neutral">No answers</StatusPill>
                      )}
                    </TD>
                    <TD align="right" className="text-muted-foreground">
                      {daysAgo(o.created_at)}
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
