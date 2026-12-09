import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, GraduationCap } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { num, resolvePeriod } from "@/lib/analytics/period";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { orgPeople } from "@/lib/reviews/people";
import {
  coachingFlags,
  sessionDate,
  weakestCriteria,
  type CriterionStat,
} from "@/lib/coaching/coaching";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ReportFilters } from "@/components/app/report-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Coaching" };

export default async function CoachingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const supabase = await createClient();

  if (!can(role, "coaching.manage")) {
    // Agents go straight to their own coaching page.
    const { data: me } = await supabase
      .from("agents")
      .select("id")
      .eq("org_id", org.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (me) redirect(`/app/${org.slug}/coaching/agents/${me.id}`);
    return (
      <>
        <PageHeader title="Coaching" />
        <PageBody>
          <EmptyState
            icon={GraduationCap}
            title={role === "agent" ? "Your account isn't linked to an agent yet" : "Coaching is for supervisors and QA leads"}
            description={
              role === "agent"
                ? "Ask an admin to link your login to your agent profile in Settings → Agents. Your coaching will show here."
                : "Ask an admin for a supervisor or QA lead role to coach agents."
            }
          />
        </PageBody>
      </>
    );
  }

  const period = resolvePeriod(sp.p);
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };
  const prevRange = { p_org: org.id, p_from: period.prevFrom, p_to: period.from };
  const [
    { data: agents },
    { data: stats },
    { data: prevStats },
    { data: crit },
    { data: team },
    { data: focus },
    { data: planned },
    { data: recent },
    info,
    people,
  ] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name")
      .eq("org_id", org.id)
      .eq("archived", false)
      .order("display_name")
      .limit(1000),
    supabase.rpc("analytics_agents", range),
    supabase.rpc("analytics_agents", prevRange),
    supabase.rpc("analytics_agent_criteria", range),
    supabase.rpc("analytics_summary", range),
    supabase
      .from("coaching_focus_areas")
      .select("agent_id")
      .eq("org_id", org.id)
      .eq("status", "active"),
    supabase
      .from("coaching_sessions")
      .select("id, agent_id, coach_id, scheduled_for")
      .eq("org_id", org.id)
      .eq("status", "planned")
      .order("scheduled_for", { ascending: true, nullsFirst: false })
      .limit(50),
    supabase
      .from("coaching_sessions")
      .select("agent_id, completed_at")
      .eq("org_id", org.id)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1000),
    criterionInfo(org.id),
    orgPeople(org.id),
  ]);

  if (!agents?.length)
    return (
      <>
        <PageHeader title="Coaching" />
        <PageBody>
          <EmptyState
            icon={GraduationCap}
            title="No agents yet"
            description="Add your agents in Settings → Agents. Each one gets a coaching page with their scores, focus areas, notes and sessions."
          />
        </PageBody>
      </>
    );

  const teamAvg = num(team?.[0]?.avg_pct);
  const statBy = new Map((stats ?? []).map((s) => [s.agent_id, s]));
  const prevBy = new Map((prevStats ?? []).map((s) => [s.agent_id, num(s.avg_pct)]));
  const critBy = new Map<string, CriterionStat[]>();
  for (const c of crit ?? []) {
    const list = critBy.get(c.agent_id) ?? [];
    list.push({ key: c.criterion_key, applicable: Number(c.applicable), met: Number(c.met) });
    critBy.set(c.agent_id, list);
  }
  const focusCount = new Map<string, number>();
  for (const f of focus ?? []) focusCount.set(f.agent_id, (focusCount.get(f.agent_id) ?? 0) + 1);
  const lastSession = new Map<string, string>();
  for (const r of recent ?? [])
    if (r.completed_at && !lastSession.has(r.agent_id)) lastSession.set(r.agent_id, r.completed_at);
  const nextSession = new Map<string, { id: string; scheduled_for: string | null }>();
  for (const s of planned ?? []) if (!nextSession.has(s.agent_id)) nextSession.set(s.agent_id, s);
  const nameById = new Map(agents.map((a) => [a.id, a.display_name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));

  const rows = agents
    .map((a) => {
      const s = statBy.get(a.id);
      const calls = Number(s?.calls ?? 0);
      const avg = num(s?.avg_pct);
      const flags = coachingFlags({
        calls,
        avg,
        prevAvg: prevBy.get(a.id) ?? null,
        criticalMisses: Number(s?.critical_misses ?? 0),
        teamAvg,
      });
      const weakest = weakestCriteria(critBy.get(a.id) ?? [], 1)[0];
      return {
        id: a.id,
        name: a.display_name,
        calls,
        avg,
        flags,
        weakest: weakest
          ? { label: criterionLabel(info, weakest.key), rate: weakest.rate }
          : null,
        focus: focusCount.get(a.id) ?? 0,
        last: lastSession.get(a.id) ?? null,
        next: nextSession.get(a.id) ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.flags.length - a.flags.length ||
        (a.calls ? 0 : 1) - (b.calls ? 0 : 1) ||
        (a.avg ?? 101) - (b.avg ?? 101) ||
        a.name.localeCompare(b.name),
    );
  const needing = rows.filter((r) => r.flags.length).length;

  return (
    <>
      <PageHeader
        title="Coaching"
        description="Who needs help, what to work on, and what you agreed. Agents see their own page, their shared notes and their sessions."
      />
      <PageBody className="grid gap-6">
        <ReportFilters period={period.key} />

        {(planned?.length ?? 0) > 0 && (
          <section className="bg-card rounded-xl border">
            <h2 className="border-b px-4 py-3 font-medium sm:px-5">Planned sessions</h2>
            <ul className="divide-y">
              {planned!.slice(0, 8).map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden />
                  <Link
                    href={`/app/${org.slug}/coaching/sessions/${s.id}`}
                    className="min-w-0 flex-1 truncate text-sm font-medium underline-offset-2 hover:underline"
                  >
                    {nameById.get(s.agent_id) ?? "Agent"}
                  </Link>
                  <span className="text-muted-foreground text-xs">
                    {s.coach_id === user.id ? "You" : (personName.get(s.coach_id ?? "") ?? "")}
                  </span>
                  <span className="text-xs tabular-nums">{sessionDate(s.scheduled_for)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="bg-card overflow-x-auto rounded-xl border">
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 className="font-medium">Agents</h2>
            <p className="text-muted-foreground text-sm">
              {needing
                ? `${needing} agent${needing === 1 ? "" : "s"} may need coaching, shown first.`
                : "Nobody stands out in this period."}{" "}
              Team average {teamAvg == null ? "—" : `${Math.round(teamAvg)}%`}.
            </p>
          </div>
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium sm:px-5">Agent</th>
                <th className="px-4 py-2.5 text-right font-medium">Calls</th>
                <th className="px-4 py-2.5 text-right font-medium">Average</th>
                <th className="px-4 py-2.5 font-medium">Most missed</th>
                <th className="px-4 py-2.5 font-medium">Coaching</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3 sm:px-5">
                    <Link
                      href={`/app/${org.slug}/coaching/agents/${r.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {r.name}
                    </Link>
                    {r.flags.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {r.flags.map((f) => (
                          <Badge
                            key={f.kind}
                            className={cn(
                              f.kind === "critical"
                                ? "bg-alert-soft text-alert"
                                : "bg-review-soft text-review",
                            )}
                          >
                            {f.text}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.calls || "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {r.avg == null ? "—" : `${Math.round(r.avg)}%`}
                  </td>
                  <td className="px-4 py-3">
                    {r.weakest ? (
                      <>
                        <span className="block max-w-56 truncate">{r.weakest.label}</span>
                        <span className="text-muted-foreground text-xs">
                          met on {Math.round(r.weakest.rate)}% of calls
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="text-muted-foreground px-4 py-3 text-xs">
                    <span className="block">
                      {r.focus
                        ? `${r.focus} focus area${r.focus === 1 ? "" : "s"}`
                        : "No focus areas"}
                    </span>
                    <span className="block">
                      {r.next
                        ? `Next: ${sessionDate(r.next.scheduled_for)}`
                        : r.last
                          ? `Last coached ${new Date(r.last).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                          : "Not coached yet"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/app/${org.slug}/coaching/agents/${r.id}`}>Coach</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </PageBody>
    </>
  );
}
