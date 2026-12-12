import Link from "next/link";
import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { isPeriodKey, orgTimeZone } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { orgPeople } from "@/lib/reviews/people";
import { weakestCriteria, type CriterionStat } from "@/lib/coaching/coaching";
import {
  EFFECT_DAYS,
  RECORD_VIEWS,
  RECORD_VIEW_LABEL,
  coachingEffect,
  inRecordView,
  parseRecordView,
  recordState,
  type RecordView,
} from "@/lib/coaching/records";
import { COACHING_STATE_LABELS } from "@/lib/performance/ranking";
import {
  NO_FILTERS,
  loadPerformanceBoard,
  loadPerformanceDirectory,
} from "@/lib/performance/load";
import { localDay } from "@/lib/dates";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Kpi, KpiGrid } from "@/components/app/kpi";
import { Panel } from "@/components/app/panel";
import { cn } from "@/lib/utils";
import { dayText } from "./coaching-ui";
import {
  AgentsToCoachTable,
  CoachingRecordsTable,
  type CoachAgentRow,
  type CoachingRecordRow,
} from "./coaching-tables";

export const metadata = { title: "Coaching" };

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export default async function CoachingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Search>;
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
            title={
              role === "agent"
                ? "Your account isn't linked to an agent yet"
                : "Coaching is for supervisors and QA leads"
            }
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

  const period = await pagePeriod(first(sp.p));
  const view = parseRecordView(first(sp.records));
  const pParam = isPeriodKey(first(sp.p)) ? first(sp.p)! : null;
  const base = `/app/${org.slug}/coaching`;
  const hrefFor = (records: RecordView) => {
    const q = new URLSearchParams();
    if (pParam) q.set("p", pParam);
    if (records !== "open") q.set("records", records);
    const s = q.toString();
    return `${base}${s ? `?${s}` : ""}#records`;
  };

  const directory = await loadPerformanceDirectory(org.id);
  const [
    board,
    { data: crit },
    { data: sessions },
    { data: actions },
    info,
    people,
  ] = await Promise.all([
    loadPerformanceBoard({
      orgId: org.id,
      rankingSettings: org.ranking_settings,
      range: period,
      filters: NO_FILTERS,
      directory,
    }),
    supabase.rpc("analytics_agent_criteria", {
      p_org: org.id,
      p_from: period.from,
      p_to: period.to,
    }),
    supabase
      .from("coaching_sessions")
      .select(
        "id, agent_id, coach_id, status, scheduled_for, focus_keys, call_ids, agenda, completed_at, created_at",
      )
      .eq("org_id", org.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("coaching_actions")
      .select("id, agent_id, session_id, title, status, due_on, created_at")
      .eq("org_id", org.id)
      .order("created_at", { ascending: true })
      .limit(2000),
    criterionInfo(org.id),
    orgPeople(org.id),
  ]);

  if (!directory.agents.length)
    return (
      <>
        <PageHeader title="Coaching" />
        <PageBody>
          <EmptyState
            icon={GraduationCap}
            title="No agents yet"
            description="Add your agents in Settings → Agents. Each one gets a coaching page with their scores, focus areas, actions, notes and sessions."
          />
        </PageBody>
      </>
    );

  const completedIds = (sessions ?? [])
    .filter((s) => s.status === "completed")
    .map((s) => s.id);
  const { data: effects } = completedIds.length
    ? await supabase.rpc("coaching_effect", {
        p_org: org.id,
        p_sessions: completedIds,
        p_days: EFFECT_DAYS,
      })
    : { data: [] };

  const today = localDay(orgTimeZone(org.country));
  const agentName = new Map(directory.agents.map((a) => [a.id, a.name]));
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const nameOf = (id: string | null) =>
    !id
      ? "—"
      : id === user.id
        ? "You"
        : (personName.get(id) ?? "A former member");
  const effectBy = new Map((effects ?? []).map((e) => [e.session_id, e]));

  // Criteria responsible: each agent's most-missed criteria in the period.
  const critBy = new Map<string, CriterionStat[]>();
  for (const c of crit ?? []) {
    const list = critBy.get(c.agent_id) ?? [];
    list.push({
      key: c.criterion_key,
      applicable: Number(c.applicable),
      met: Number(c.met),
    });
    critBy.set(c.agent_id, list);
  }

  // Open coaching for each agent: the next planned session and open actions.
  const openActionsBy = new Map<string, number>();
  const actionsBySession = new Map<string, NonNullable<typeof actions>>();
  for (const a of actions ?? []) {
    if (a.status === "open")
      openActionsBy.set(a.agent_id, (openActionsBy.get(a.agent_id) ?? 0) + 1);
    if (a.session_id) {
      const list = actionsBySession.get(a.session_id) ?? [];
      list.push(a);
      actionsBySession.set(a.session_id, list);
    }
  }
  const nextSession = new Map<string, string | null>();
  for (const s of [...(sessions ?? [])].reverse())
    if (s.status === "planned" && !nextSession.has(s.agent_id))
      nextSession.set(s.agent_id, s.scheduled_for);

  const toCoach = board.rows
    .filter(
      (r) =>
        r.coaching.state === "needs_coaching" ||
        r.coaching.state === "in_coaching",
    )
    .sort(
      (a, b) =>
        Number(b.coaching.state === "needs_coaching") -
          Number(a.coaching.state === "needs_coaching") ||
        b.coaching.reasons.length - a.coaching.reasons.length ||
        (a.metrics.qa ?? 101) - (b.metrics.qa ?? 101) ||
        a.name.localeCompare(b.name),
    );
  const needing = toCoach.filter((r) => r.coaching.state === "needs_coaching");
  const shown = new Set(toCoach.map((r) => r.id));
  const others = directory.agents.filter((a) => !shown.has(a.id));

  const records = (sessions ?? []).map((s) => {
    const acts = actionsBySession.get(s.id) ?? [];
    const state = recordState({
      status: s.status,
      scheduledFor: s.scheduled_for,
      actions: acts.map((a) => ({ status: a.status, dueOn: a.due_on })),
      today,
    });
    const openActs = acts.filter((a) => a.status === "open");
    return {
      id: s.id,
      agentId: s.agent_id,
      agent: agentName.get(s.agent_id) ?? "Archived agent",
      areas: s.focus_keys.map((k) => criterionLabel(info, k)),
      calls: s.call_ids.length,
      action: openActs[0]?.title ?? acts[0]?.title ?? null,
      moreActions: Math.max(0, (openActs.length || acts.length) - 1),
      agenda: s.agenda,
      coach: nameOf(s.coach_id),
      state,
      effect: coachingEffect(effectBy.get(s.id), {
        completed: s.status === "completed",
        hasFocus: s.focus_keys.length > 0,
      }),
      completedAt: s.completed_at,
      createdAt: s.created_at,
    };
  });
  const counts = Object.fromEntries(
    RECORD_VIEWS.map((v) => [
      v,
      records.filter((r) => inRecordView(r.state, v)).length,
    ]),
  ) as Record<RecordView, number>;
  const listed = records
    .filter((r) => inRecordView(r.state, view))
    .sort((a, b) =>
      view === "open"
        ? (a.state.due ?? "9999").localeCompare(b.state.due ?? "9999") ||
          b.createdAt.localeCompare(a.createdAt)
        : (b.completedAt ?? b.createdAt).localeCompare(
            a.completedAt ?? a.createdAt,
          ),
    );

  const openActions = (actions ?? []).filter((a) => a.status === "open");
  const overdueActions = openActions.filter(
    (a) => a.due_on != null && a.due_on < today,
  ).length;
  const heldInPeriod = (sessions ?? []).filter(
    (s) =>
      s.status === "completed" &&
      s.completed_at &&
      s.completed_at >= period.from &&
      s.completed_at < period.to,
  ).length;
  const measured = records.filter((r) => r.effect.kind === "measured");
  const improved = measured.filter((r) => {
    const e = r.effect;
    if (e.kind !== "measured") return false;
    return (e.basis === "focus" ? e.focus! : e.score).change > 0;
  }).length;

  const agentRows: CoachAgentRow[] = toCoach.map((r) => {
    const open = openActionsBy.get(r.id) ?? 0;
    const next = nextSession.get(r.id);
    return {
      id: r.id,
      href: `${base}/agents/${r.id}`,
      name: r.name,
      team: r.team,
      reasons: r.coaching.reasons,
      weak: weakestCriteria(critBy.get(r.id) ?? [], 2).map((w) => ({
        key: w.key,
        label: criterionLabel(info, w.key),
        rate: w.rate,
        applicable: w.applicable,
      })),
      qa: r.metrics.qa,
      calls: r.metrics.calls,
      inCoaching: r.coaching.state === "in_coaching",
      stateLabel: COACHING_STATE_LABELS[r.coaching.state],
      coachingLine:
        [
          next !== undefined
            ? next
              ? `Session ${dayText(next)}`
              : "Session planned"
            : null,
          open ? `${open} action${open === 1 ? "" : "s"} open` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Not in coaching",
    };
  });
  const recordRows: CoachingRecordRow[] = listed.map((r) => ({
    id: r.id,
    href: `${base}/sessions/${r.id}`,
    agent: r.agent,
    when: r.completedAt
      ? `held ${dayText(r.completedAt.slice(0, 10))}`
      : `set up ${dayText(r.createdAt.slice(0, 10))}`,
    areas: r.areas,
    calls: r.calls,
    action: r.action,
    moreActions: r.moreActions,
    agenda: r.agenda,
    coach: r.coach,
    state: r.state,
    effect: r.effect,
  }));

  return (
    <>
      <PageHeader
        title="Coaching"
        description="Who needs coaching and why, what was agreed with each agent, and whether it worked. Agents see their own page, their actions and their sessions."
      />
      <PageBody className="grid gap-6">
        <KpiGrid className="xl:grid-cols-4">
          <Kpi
            label="Agents needing coaching"
            value={String(needing.length)}
            caption={`of ${board.rows.length} agent${board.rows.length === 1 ? "" : "s"} with audited calls`}
            tone={needing.length ? "review" : undefined}
            href="#agents"
          />
          <Kpi
            label="Open actions"
            value={String(openActions.length)}
            caption={
              overdueActions ? `${overdueActions} overdue` : "None overdue"
            }
            tone={overdueActions ? "alert" : undefined}
            href={hrefFor("open")}
          />
          <Kpi
            label="Sessions held"
            value={String(heldInPeriod)}
            caption="completed in this period"
            href={hrefFor("completed")}
          />
          <Kpi
            label="Improved after coaching"
            value={measured.length ? `${improved} of ${measured.length}` : "—"}
            caption={
              measured.length
                ? `sessions with enough calls to compare, ${EFFECT_DAYS} days before and after`
                : "Shows once completed sessions have audited calls on both sides"
            }
          />
        </KpiGrid>

        <Panel
          id="agents"
          title="Agents who need coaching"
          description="Flagged by the same rules as Agent performance, with the criteria they miss most in this period."
        >
          {toCoach.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {board.rows.length
                ? "No agent needs coaching in this period."
                : "No audited calls in this period, so nobody is flagged yet."}
            </p>
          ) : (
            <AgentsToCoachTable rows={agentRows} />
          )}
          {others.length > 0 && (
            <details className="text-sm">
              <summary className="text-muted-foreground hover:text-foreground cursor-pointer">
                Coach another agent ({others.length})
              </summary>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                {others.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={`${base}/agents/${a.id}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {a.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Panel>

        <Panel
          id="records"
          title="Coaching records"
          description={`Each session: the area worked on, example calls, the action agreed, who coaches, when it's due, and the change in the ${EFFECT_DAYS} days after against the ${EFFECT_DAYS} days before.`}
        >
          <nav
            aria-label="Coaching record lists"
            className="-mt-1 flex flex-wrap gap-1 border-b"
          >
            {RECORD_VIEWS.map((v) => (
              <Link
                key={v}
                href={hrefFor(v)}
                scroll={false}
                aria-current={v === view ? "page" : undefined}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm",
                  v === view
                    ? "border-foreground text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {RECORD_VIEW_LABEL[v]}
                <span className="text-muted-foreground tabular-nums">
                  {" "}
                  {counts[v]}
                </span>
              </Link>
            ))}
          </nav>
          {listed.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {records.length === 0
                ? "No coaching sessions yet. Open an agent above and plan one: pick the criteria to work on and the calls to listen to together."
                : view === "open"
                  ? "Nothing in progress: no planned sessions and no open actions."
                  : "No completed sessions yet."}
            </p>
          ) : (
            <CoachingRecordsTable rows={recordRows} />
          )}
        </Panel>
      </PageBody>
    </>
  );
}
