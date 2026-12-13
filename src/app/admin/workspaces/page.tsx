import Link from "next/link";
import { Search } from "lucide-react";
import { TBody, TD, TH, THead, TR, Table } from "@/components/app/data-table";
import {
  AdminHeader,
  PLAN_TONE,
  StatusPill,
  adminDate,
  countryName,
  volumeLabel,
} from "@/components/admin/ui";
import { Input } from "@/components/ui/input";
import { SUBSCRIPTION_LABEL } from "@/lib/billing/format";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { industryLabel } from "@/lib/validation/org";

export const metadata = { title: "Workspaces" };

const SHOW = [
  { value: "all", label: "All" },
  { value: "answered", label: "Answered onboarding" },
  { value: "no-answers", label: "No answers" },
] as const;
type Show = (typeof SHOW)[number]["value"];

/** Every customer workspace, with search and a filter on onboarding answers. */
export default async function AdminWorkspacesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; show?: string }>;
}) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const show: Show = SHOW.some((s) => s.value === sp.show)
    ? (sp.show as Show)
    : "all";

  const db = createAdminClient();
  const [{ data: orgs, error }, { data: members }, { data: subs }] =
    await Promise.all([
      db
        .from("organizations")
        .select(
          "id, name, slug, industry, country, agent_count, qa_analyst_count, expected_monthly_calls, onboarded_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500),
      db.from("org_members").select("org_id, user_id, role"),
      db.from("subscriptions").select("org_id, status"),
    ]);

  const owner = new Map<string, string>();
  const memberCount = new Map<string, number>();
  for (const m of members ?? []) {
    memberCount.set(m.org_id, (memberCount.get(m.org_id) ?? 0) + 1);
    if (m.role === "owner" && !owner.has(m.org_id))
      owner.set(m.org_id, m.user_id);
  }
  const ownerIds = [...new Set(owner.values())];
  const { data: people } = ownerIds.length
    ? await db
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ownerIds)
    : { data: [] };
  const person = new Map((people ?? []).map((p) => [p.id, p]));
  const plan = new Map((subs ?? []).map((s) => [s.org_id, s.status]));

  const all = (orgs ?? []).map((o) => ({
    ...o,
    owner: person.get(owner.get(o.id) ?? "") ?? null,
  }));
  const counts: Record<Show, number> = {
    all: all.length,
    answered: all.filter((o) => o.onboarded_at).length,
    "no-answers": all.filter((o) => !o.onboarded_at).length,
  };
  const rows = all.filter((o) => {
    if (show === "answered" && !o.onboarded_at) return false;
    if (show === "no-answers" && o.onboarded_at) return false;
    if (!q) return true;
    return [o.name, o.slug, o.owner?.email, o.owner?.full_name]
      .filter(Boolean)
      .some((v) => v!.toLowerCase().includes(q));
  });
  const hrefFor = (next: Show) => {
    const p = new URLSearchParams();
    if (next !== "all") p.set("show", next);
    if (q) p.set("q", q);
    const s = p.toString();
    return `/admin/workspaces${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <AdminHeader
        title="Workspaces"
        description="Every customer workspace, newest first. Open one to see its onboarding answers, team and billing."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Filter workspaces"
          className="bg-muted/60 inline-flex rounded-lg p-0.5"
        >
          {SHOW.map((s) => (
            <Link
              key={s.value}
              href={hrefFor(s.value)}
              aria-current={show === s.value ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
                show === s.value
                  ? "bg-card text-foreground font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
              <span className="text-muted-foreground ml-1.5 tabular-nums">
                {counts[s.value]}
              </span>
            </Link>
          ))}
        </nav>
        <form role="search" className="relative w-full sm:w-72">
          {show !== "all" && <input type="hidden" name="show" value={show} />}
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Search name or owner email"
            aria-label="Search workspaces"
            className="pl-8"
          />
        </form>
      </div>

      {error && <p className="text-alert text-sm">{error.message}</p>}

      {rows.length === 0 ? (
        <div className="bg-card text-muted-foreground rounded-xl border px-6 py-12 text-center text-sm">
          {q
            ? `No workspace matches “${sp.q}”.`
            : "No workspaces in this view yet."}
        </div>
      ) : (
        <Table label="Workspaces">
          <THead>
            <tr>
              <TH>Workspace</TH>
              <TH>Owner</TH>
              <TH align="right">Agents</TH>
              <TH align="right">QA analysts</TH>
              <TH>Calls a month</TH>
              <TH>Plan</TH>
              <TH>Onboarding</TH>
              <TH align="right">Created</TH>
            </tr>
          </THead>
          <TBody>
            {rows.map((o) => {
              const status = plan.get(o.id) ?? "pilot";
              const members = memberCount.get(o.id) ?? 0;
              return (
                <TR key={o.id}>
                  <TD className="max-w-64">
                    <Link
                      href={`/admin/workspaces/${o.id}`}
                      className="block truncate font-medium underline-offset-2 hover:underline"
                    >
                      {o.name}
                    </Link>
                    <span className="text-muted-foreground block truncate text-xs">
                      {[industryLabel(o.industry), countryName(o.country)]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </TD>
                  <TD className="max-w-56">
                    {o.owner ? (
                      <>
                        <span className="block truncate">
                          {o.owner.full_name || o.owner.email}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {members} {members === 1 ? "member" : "members"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No owner</span>
                    )}
                  </TD>
                  <TD align="right">
                    {o.agent_count?.toLocaleString("en") ?? (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </TD>
                  <TD align="right">
                    {o.qa_analyst_count?.toLocaleString("en") ?? (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap">
                    {volumeLabel(o.expected_monthly_calls)}
                  </TD>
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
                  <TD
                    align="right"
                    className="text-muted-foreground whitespace-nowrap"
                  >
                    {adminDate(o.created_at)}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}
    </>
  );
}
