import Link from "next/link";
import { redirect } from "next/navigation";
import { Network, Plus, UsersRound } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { pagePeriod } from "@/lib/analytics/period-server";
import { num, rate } from "@/lib/analytics/period";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import {
  AgentTeamSelect,
  DepartmentDialog,
  DepartmentMenu,
  TeamAgentsButton,
  TeamDialog,
  TeamMenu,
  type AgentOption,
} from "./team-forms";

export const metadata = { title: "Teams & departments" };

/** Results summed over teams, so departments add up exactly. */
type Totals = {
  agents: number;
  calls: number;
  scoreSum: number;
  checked: number;
  breached: number;
  critical: number;
};
const ZERO: Totals = {
  agents: 0,
  calls: 0,
  scoreSum: 0,
  checked: 0,
  breached: 0,
  critical: 0,
};
function add(a: Totals, b: Totals): Totals {
  return {
    agents: a.agents + b.agents,
    calls: a.calls + b.calls,
    scoreSum: a.scoreSum + b.scoreSum,
    checked: a.checked + b.checked,
    breached: a.breached + b.breached,
    critical: a.critical + b.critical,
  };
}
const average = (t: Totals) =>
  t.calls ? Math.round((t.scoreSum / t.calls) * 10) / 10 : null;
const compliance = (t: Totals) => rate(t.checked - t.breached, t.checked);
const pct = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)}%`);

export default async function TeamsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.view_all")) redirect(`/app/${org.slug}`);
  const canManage = can(role, "agents.manage");
  const period = await pagePeriod(sp.p);
  const supabase = await createClient();

  const [
    { data: departments },
    { data: teams },
    { data: agentRows },
    { data: perf },
  ] = await Promise.all([
    supabase
      .from("departments")
      .select("id, name")
      .eq("org_id", org.id)
      .order("name"),
    supabase
      .from("teams")
      .select("id, name, department_id, leader_name")
      .eq("org_id", org.id)
      .order("name"),
    supabase
      .from("agents")
      .select("id, display_name, team_id")
      .eq("org_id", org.id)
      .eq("archived", false)
      .order("display_name")
      .limit(2000),
    supabase.rpc("team_performance", {
      p_org: org.id,
      p_from: period.from,
      p_to: period.to,
    }),
  ]);

  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const agents: AgentOption[] = (agentRows ?? []).map((a) => ({
    id: a.id,
    name: a.display_name,
    teamId: a.team_id,
    teamName: a.team_id ? (teamName.get(a.team_id) ?? null) : null,
  }));
  const members = new Map<string, number>();
  for (const a of agents)
    if (a.teamId) members.set(a.teamId, (members.get(a.teamId) ?? 0) + 1);
  const results = new Map<string | null, Totals>();
  for (const r of perf ?? [])
    results.set(r.team_id, {
      agents: num(r.agents) ?? 0,
      calls: num(r.calls) ?? 0,
      scoreSum: num(r.score_sum) ?? 0,
      checked: num(r.checked_calls) ?? 0,
      breached: num(r.breached_calls) ?? 0,
      critical: num(r.critical_calls) ?? 0,
    });
  const deptOptions = (departments ?? []).map((d) => ({
    id: d.id,
    name: d.name,
  }));
  const teamOptions = (teams ?? []).map((t) => ({ id: t.id, name: t.name }));
  const groups = [
    ...(departments ?? []).map((d) => ({
      department: d as { id: string; name: string } | null,
      teams: (teams ?? []).filter((t) => t.department_id === d.id),
    })),
    {
      department: null,
      teams: (teams ?? []).filter((t) => !t.department_id),
    },
  ].filter((g) => g.department || g.teams.length);
  const unassigned = agents.filter((a) => !a.teamId);
  const periodLabel = period.label.toLowerCase();
  const agentsHref = `/app/${org.slug}/settings/agents`;

  return (
    <>
      <PageHeader
        title="Teams & departments"
        description={`Group agents into teams and teams into departments. Scorecards can apply to a department, and reports and rankings filter by both. Results are for the ${periodLabel}.`}
        actions={
          canManage && (
            <>
              <Button asChild variant="ghost">
                <Link href={agentsHref}>
                  <UsersRound /> Agents
                </Link>
              </Button>
              <DepartmentDialog
                orgId={org.id}
                trigger={
                  <Button variant="outline">
                    <Plus /> New department
                  </Button>
                }
              />
              <TeamDialog
                orgId={org.id}
                departments={deptOptions}
                trigger={
                  <Button>
                    <Plus /> New team
                  </Button>
                }
              />
            </>
          )
        }
      />
      <PageBody className="grid gap-5">
        {agents.length === 0 && groups.length === 0 ? (
          <EmptyState
            icon={Network}
            title="Add your agents first"
            description="Teams group the agents whose calls you audit. Add agents by hand, import a spreadsheet or bring them in from your phone system, then put them into teams."
            action={
              canManage && (
                <Button asChild>
                  <Link href={agentsHref}>
                    <UsersRound /> Add agents
                  </Link>
                </Button>
              )
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={Network}
            title="No teams yet"
            description="Create a department such as Customer care or Collections, then the teams in it, and choose each team's agents. Agents without a team still have their calls audited."
            action={
              canManage && (
                <div className="flex flex-wrap justify-center gap-2">
                  <DepartmentDialog
                    orgId={org.id}
                    trigger={
                      <Button variant="outline">
                        <Plus /> New department
                      </Button>
                    }
                  />
                  <TeamDialog
                    orgId={org.id}
                    departments={deptOptions}
                    trigger={
                      <Button>
                        <Plus /> New team
                      </Button>
                    }
                  />
                </div>
              )
            }
          />
        ) : (
          groups.map((g) => {
            const total = g.teams.reduce(
              (sum, t) => add(sum, results.get(t.id) ?? ZERO),
              ZERO,
            );
            const people = g.teams.reduce(
              (n, t) => n + (members.get(t.id) ?? 0),
              0,
            );
            const title = g.department?.name ?? "Teams without a department";
            return (
              <section
                key={g.department?.id ?? "none"}
                aria-label={title}
                className="bg-card min-w-0 rounded-lg border"
              >
                <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="font-medium">{title}</h2>
                    <p className="text-muted-foreground text-xs">
                      {g.teams.length} team{g.teams.length === 1 ? "" : "s"} ·{" "}
                      {people} agent{people === 1 ? "" : "s"}
                      {total.calls > 0 && (
                        <>
                          {" "}
                          · {total.calls.toLocaleString("en")} call
                          {total.calls === 1 ? "" : "s"} audited · average{" "}
                          {pct(average(total))}
                          {compliance(total) != null &&
                            ` · compliance ${pct(compliance(total))}`}
                        </>
                      )}
                    </p>
                  </div>
                  {canManage && g.department && (
                    <div className="flex items-center gap-1">
                      <TeamDialog
                        orgId={org.id}
                        departments={deptOptions}
                        defaultDepartmentId={g.department.id}
                        trigger={
                          <Button variant="ghost" size="sm">
                            <Plus /> Team
                          </Button>
                        }
                      />
                      <DepartmentMenu
                        orgId={org.id}
                        department={g.department}
                        teamCount={g.teams.length}
                      />
                    </div>
                  )}
                </header>
                {g.teams.length === 0 ? (
                  <p className="text-muted-foreground px-4 py-4 text-sm">
                    No teams in this department yet.
                  </p>
                ) : (
                  <Table bare label={`Teams in ${title}`}>
                    <THead>
                      <tr>
                        <TH>Team</TH>
                        <TH>Team leader</TH>
                        <TH align="right">Agents</TH>
                        <TH align="right">Calls audited</TH>
                        <TH align="right">Average score</TH>
                        <TH align="right">Compliance</TH>
                        <TH align="right">Critical failures</TH>
                        {canManage && (
                          <TH>
                            <span className="sr-only">Actions</span>
                          </TH>
                        )}
                      </tr>
                    </THead>
                    <TBody>
                      {g.teams.map((t) => {
                        const r = results.get(t.id) ?? ZERO;
                        const size = members.get(t.id) ?? 0;
                        return (
                          <TR key={t.id}>
                            <TD className="font-medium">{t.name}</TD>
                            <TD className="text-muted-foreground">
                              {t.leader_name ?? "—"}
                            </TD>
                            <TD align="right">
                              {canManage ? (
                                <TeamAgentsButton
                                  orgId={org.id}
                                  team={{ id: t.id, name: t.name }}
                                  agents={agents}
                                >
                                  {size}
                                </TeamAgentsButton>
                              ) : (
                                size
                              )}
                            </TD>
                            <TD align="right">
                              {r.calls.toLocaleString("en")}
                            </TD>
                            <TD align="right">{pct(average(r))}</TD>
                            <TD align="right">{pct(compliance(r))}</TD>
                            <TD
                              align="right"
                              className={r.critical ? "text-alert" : undefined}
                            >
                              {r.critical}
                            </TD>
                            {canManage && (
                              <TD align="right" className="w-10">
                                <TeamMenu
                                  orgId={org.id}
                                  team={{
                                    id: t.id,
                                    name: t.name,
                                    departmentId: t.department_id,
                                    leaderName: t.leader_name,
                                  }}
                                  departments={deptOptions}
                                  agents={agents}
                                />
                              </TD>
                            )}
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                )}
              </section>
            );
          })
        )}

        {unassigned.length > 0 && (
          <section
            aria-label="Agents without a team"
            className="bg-card min-w-0 rounded-lg border"
          >
            <header className="border-b px-4 py-3">
              <h2 className="font-medium">Agents without a team</h2>
              <p className="text-muted-foreground text-xs">
                {unassigned.length} agent{unassigned.length === 1 ? "" : "s"}.
                Their calls are audited as usual; they just don&apos;t count
                toward a team.
              </p>
            </header>
            <ul className="divide-y">
              {unassigned.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <span className="truncate">{a.name}</span>
                  {canManage && teamOptions.length > 0 && (
                    <AgentTeamSelect
                      orgId={org.id}
                      agent={{ id: a.id, name: a.name }}
                      teams={teamOptions}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </PageBody>
    </>
  );
}
