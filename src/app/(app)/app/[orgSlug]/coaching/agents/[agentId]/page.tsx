import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Lock,
  MessageSquare,
  Target,
} from "lucide-react";
import { z } from "zod";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import {
  bucketDates,
  delta,
  num,
  orgUtcOffsetHours,
  rate,
} from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { defaultPassMark } from "@/lib/analytics/scope";
import { orgPeople } from "@/lib/reviews/people";
import {
  FOCUS_STATE_LABEL,
  focusProgress,
  sessionDate,
  weakestCriteria,
  type CriterionStat,
} from "@/lib/coaching/coaching";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { orgTimeZone } from "@/lib/analytics/period";
import { addDays, localDay } from "@/lib/dates";
import { ActionList } from "../../coaching-ui";
import { ScoreTrendChart, ShareBar } from "@/components/app/charts";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CoachingStatus } from "@/lib/supabase/database.types";
import {
  CloseFocusButtons,
  DeleteNoteButton,
  ActionForm,
  FocusForm,
  NoteForm,
  PlanSessionForm,
} from "../../coaching-forms";

export const metadata = { title: "Coaching" };

const STATUS: Record<CoachingStatus, { label: string; className: string }> = {
  planned: { label: "Planned", className: "bg-review-soft text-review" },
  completed: { label: "Completed", className: "bg-pass-soft text-pass" },
  cancelled: {
    label: "Cancelled",
    className: "bg-muted text-muted-foreground",
  },
};

const FOCUS_CLASS = {
  achieved: "bg-pass-soft text-pass",
  improving: "bg-pass-soft text-pass",
  flat: "bg-muted text-foreground",
  slipping: "bg-alert-soft text-alert",
  no_data: "bg-muted text-muted-foreground",
} as const;

function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function AgentCoachingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; agentId: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const [{ orgSlug, agentId }, sp] = await Promise.all([params, searchParams]);
  if (!z.string().uuid().safeParse(agentId).success) notFound();
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("agents")
    .select("id, display_name, user_id, archived")
    .eq("id", agentId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!agent) notFound();
  const coach = can(role, "coaching.manage");
  const self = agent.user_id === user.id;
  if (!coach && !self) notFound();

  const period = await pagePeriod(sp.p);
  const range = { p_org: org.id, p_from: period.from, p_to: period.to };
  const [
    { data: cur },
    { data: prev },
    { data: team },
    { data: trend },
    { data: crit },
    { data: teamCrit },
    { data: focus },
    { data: sessions },
    { data: notes },
    { data: recentCalls },
    info,
    people,
    passMark,
    { data: actions },
  ] = await Promise.all([
    supabase.rpc("analytics_summary", { ...range, p_agent: agentId }),
    supabase.rpc("analytics_summary", {
      p_org: org.id,
      p_from: period.prevFrom,
      p_to: period.from,
      p_agent: agentId,
    }),
    coach
      ? supabase.rpc("analytics_summary", range)
      : Promise.resolve({ data: null }),
    supabase.rpc("analytics_trend", {
      ...range,
      p_bucket: period.bucket,
      p_agent: agentId,
    }),
    supabase.rpc("analytics_criteria", { ...range, p_agent: agentId }),
    coach
      ? supabase.rpc("analytics_criteria", range)
      : Promise.resolve({ data: null }),
    supabase
      .from("coaching_focus_areas")
      .select(
        "id, criterion_key, label, status, target_pct, baseline_pct, created_at, closed_at",
      )
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("coaching_sessions")
      .select(
        "id, status, scheduled_for, coach_id, agenda, completed_at, acknowledged_at, created_at",
      )
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("coaching_notes")
      .select(
        "id, body, author_id, call_id, session_id, shared_with_agent, created_at",
      )
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("calls")
      .select(
        "id, original_filename, call_at, final_evaluation_id, contact_reason",
      )
      .eq("agent_id", agentId)
      .not("final_evaluation_id", "is", null)
      .order("call_at", { ascending: false })
      .limit(40),
    criterionInfo(org.id),
    orgPeople(org.id),
    defaultPassMark(org.id),
    supabase
      .from("coaching_actions")
      .select(
        "id, title, status, due_on, criterion_key, feedback, assigned_by, completed_at",
      )
      .eq("org_id", org.id)
      .eq("agent_id", agentId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const evalIds = (recentCalls ?? []).map((c) => c.final_evaluation_id!);
  const { data: evals } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select("id, score_pct, passed")
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));
  const scored = (recentCalls ?? [])
    .map((c) => ({ ...c, ev: evalById.get(c.final_evaluation_id!) }))
    .filter((c) => c.ev);
  const toDiscuss = [...scored]
    .sort((a, b) => Number(a.ev!.score_pct) - Number(b.ev!.score_pct))
    .slice(0, 8);

  const s = cur?.[0];
  const calls = Number(s?.calls ?? 0);
  const avg = num(s?.avg_pct);
  const teamAvg = num(team?.[0]?.avg_pct);
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const nameOf = (id: string | null) =>
    !id
      ? "Someone"
      : id === user.id
        ? "You"
        : (personName.get(id) ?? "A former member");

  const stats: CriterionStat[] = (crit ?? []).map((c) => ({
    key: c.criterion_key,
    applicable: Number(c.applicable),
    met: Number(c.met),
  }));
  const statByKey = new Map(stats.map((c) => [c.key, c]));
  const teamRate = new Map(
    (teamCrit ?? []).map((c) => [
      c.criterion_key,
      rate(Number(c.met), Number(c.applicable)),
    ]),
  );
  const weakest = weakestCriteria(stats, 3);
  const active = (focus ?? []).filter((f) => f.status === "active");
  const closed = (focus ?? []).filter((f) => f.status !== "active");
  const activeKeys = new Set(active.map((f) => f.criterion_key));
  const suggested = new Set(weakest.map((w) => w.key));
  const focusOptions = [
    ...new Set([...stats.map((c) => c.key), ...info.keys()]),
  ]
    .filter((k) => !activeKeys.has(k))
    .map((k) => {
      const st = statByKey.get(k);
      return {
        key: k,
        label: criterionLabel(info, k),
        rate: st ? rate(st.met, st.applicable) : null,
        suggested: suggested.has(k),
      };
    })
    .sort(
      (a, b) =>
        Number(b.suggested) - Number(a.suggested) ||
        (a.rate ?? 101) - (b.rate ?? 101) ||
        a.label.localeCompare(b.label),
    );

  const byBucket = new Map(
    (trend ?? []).map((t) => [String(t.bucket).slice(0, 10), t]),
  );
  const points = bucketDates(period, orgUtcOffsetHours(org.country)).map(
    (date) => {
      const t = byBucket.get(date);
      return {
        date,
        value: t ? num(t.avg_pct) : null,
        calls: t ? Number(t.calls) : 0,
      };
    },
  );
  const critRows = stats
    .filter((c) => c.applicable > 0)
    .map((c) => ({
      ...c,
      label: criterionLabel(info, c.key),
      rate: rate(c.met, c.applicable),
      team: teamRate.get(c.key) ?? null,
    }))
    .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  const callName = new Map(scored.map((c) => [c.id, c.original_filename]));
  const avgChange = delta(avg, num(prev?.[0]?.avg_pct));
  const today = localDay(orgTimeZone(org.country));
  const actionItems = (actions ?? []).map((a) => ({
    id: a.id,
    title: a.title,
    status: a.status,
    dueOn: a.due_on,
    area: a.criterion_key ? criterionLabel(info, a.criterion_key) : null,
    feedback: a.feedback,
    assignedBy: a.assigned_by ? nameOf(a.assigned_by) : null,
    completedAt: a.completed_at,
  }));
  const openActions = actionItems.filter((a) => a.status === "open").length;
  // The action form offers the agent's focus areas first, then their weakest criteria.
  const actionAreas = [
    ...active.map((f) => ({ key: f.criterion_key, label: f.label })),
    ...weakest
      .filter((w) => !activeKeys.has(w.key))
      .map((w) => ({ key: w.key, label: criterionLabel(info, w.key) })),
  ];

  return (
    <>
      <PageHeader
        title={self && !coach ? "My coaching" : agent.display_name}
        description={
          self && !coach
            ? "Your scores, what you're working on, and notes from your coach."
            : agent.archived
              ? "Archived agent."
              : "Scores, focus areas, notes and one-to-one sessions."
        }
        actions={
          coach ? (
            <Link
              href={`/app/${org.slug}/coaching`}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
            >
              <ArrowLeft className="size-4" /> All agents
            </Link>
          ) : null
        }
      />
      <PageBody className="grid gap-6">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Scored calls</dt>
            <dd className="mt-1 text-2xl font-semibold">{calls}</dd>
          </div>
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Average score</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {avg == null ? "—" : `${Math.round(avg)}%`}
            </dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              {avgChange != null &&
                `${avgChange > 0 ? "Up" : avgChange < 0 ? "Down" : "No change"}${avgChange ? ` ${Math.abs(avgChange)} pts` : ""} vs before`}
              {coach && teamAvg != null && ` · team ${Math.round(teamAvg)}%`}
            </dd>
          </div>
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Pass rate</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {num(s?.pass_rate) == null
                ? "—"
                : `${Math.round(num(s?.pass_rate)!)}%`}
            </dd>
          </div>
          <div className="bg-card rounded-xl border p-4">
            <dt className="text-muted-foreground text-sm">Critical misses</dt>
            <dd
              className={cn(
                "mt-1 text-2xl font-semibold",
                Number(s?.critical_misses ?? 0) > 0 && "text-alert",
              )}
            >
              {Number(s?.critical_misses ?? 0)}
            </dd>
          </div>
        </dl>

        {calls > 0 && (
          <section className="bg-card grid gap-3 rounded-xl border p-4 sm:p-5">
            <h2 className="font-medium">
              Average score by {period.bucket === "week" ? "week" : "day"}
            </h2>
            <ScoreTrendChart
              points={points}
              bucket={period.bucket}
              threshold={passMark}
              label={`${agent.display_name}'s average score by ${period.bucket}, ${period.label.toLowerCase()}.`}
            />
          </section>
        )}

        <section className="bg-card rounded-xl border">
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 className="flex items-center gap-2 font-medium">
              <Target className="size-4" aria-hidden /> Focus areas
            </h2>
            <p className="text-muted-foreground text-sm">
              {self && !coach
                ? "What you're working on. Progress is the share of your calls that fully meet it."
                : "Up to five things to work on at once. Progress is the share of calls that fully meet the criterion, against where the agent started."}
            </p>
          </div>
          {active.length > 0 && (
            <ul className="divide-y border-b">
              {active.map((f) => {
                const prog = focusProgress({
                  baseline: num(f.baseline_pct),
                  current: statByKey.get(f.criterion_key) ?? null,
                  target: f.target_pct,
                });
                return (
                  <li
                    key={f.id}
                    className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)_auto] sm:items-center sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{f.label}</p>
                      <p className="text-muted-foreground text-xs">
                        {criterionLabel(info, f.criterion_key)} · target{" "}
                        {f.target_pct}%
                        {f.baseline_pct != null &&
                          ` · started at ${Math.round(Number(f.baseline_pct))}%`}
                      </p>
                    </div>
                    <div className="grid gap-1">
                      <ShareBar value={prog.rate} />
                      <Badge className={cn("w-fit", FOCUS_CLASS[prog.state])}>
                        {FOCUS_STATE_LABEL[prog.state]}
                      </Badge>
                    </div>
                    {coach && <CloseFocusButtons focusId={f.id} />}
                  </li>
                );
              })}
            </ul>
          )}
          {active.length === 0 && (
            <p className="text-muted-foreground border-b px-4 py-3 text-sm sm:px-5">
              No focus areas yet.
              {weakest.length > 0 &&
                ` Most often missed: ${weakest.map((w) => criterionLabel(info, w.key)).join(", ")}.`}
            </p>
          )}
          {coach && active.length < 5 && (
            <div className="px-4 py-4 sm:px-5">
              <FocusForm agentId={agentId} options={focusOptions} />
            </div>
          )}
          {closed.length > 0 && (
            <details className="border-t px-4 py-3 text-sm sm:px-5">
              <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                {closed.length} closed focus area
                {closed.length === 1 ? "" : "s"}
              </summary>
              <ul className="mt-2 grid gap-1">
                {closed.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2">
                    {f.label}
                    <Badge
                      className={
                        f.status === "achieved"
                          ? "bg-pass-soft text-pass"
                          : "bg-muted text-muted-foreground"
                      }
                    >
                      {f.status === "achieved" ? "Achieved" : "Dropped"}
                    </Badge>
                    {f.closed_at && (
                      <span className="text-muted-foreground text-xs">
                        {when(f.closed_at)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section
          className="bg-card rounded-xl border"
          aria-labelledby="actions-heading"
        >
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 id="actions-heading" className="font-medium">
              Improvement actions
            </h2>
            <p className="text-muted-foreground text-sm">
              {openActions ? `${openActions} open. ` : ""}
              What {self && !coach ? "you" : agent.display_name} agreed to do,
              with due dates
              {coach ? "; mark each one done with your feedback" : ""}.
            </p>
          </div>
          <ActionList
            actions={actionItems}
            today={today}
            coach={coach}
            empty="No improvement actions yet."
          />
          {coach && !agent.archived && (
            <div className="border-t px-4 py-3 sm:px-5">
              <ActionForm
                agentId={agent.id}
                areas={actionAreas}
                defaultDue={addDays(today, 14)}
              />
            </div>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="bg-card rounded-xl border">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="flex items-center gap-2 font-medium">
                <CalendarDays className="size-4" aria-hidden /> Sessions
              </h2>
            </div>
            {sessions?.length ? (
              <ul className="divide-y">
                {sessions.map((x) => (
                  <li key={x.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/app/${org.slug}/coaching/sessions/${x.id}`}
                        className="text-sm font-medium underline-offset-2 hover:underline"
                      >
                        {x.status === "completed" && x.completed_at
                          ? when(x.completed_at)
                          : sessionDate(x.scheduled_for)}
                      </Link>
                      <Badge className={STATUS[x.status].className}>
                        {STATUS[x.status].label}
                      </Badge>
                      {x.status === "completed" && !x.acknowledged_at && (
                        <span className="text-muted-foreground text-xs">
                          {self
                            ? "Waiting for you to read it"
                            : "Not read by the agent yet"}
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      with {nameOf(x.coach_id)}
                      {x.agenda
                        ? ` · ${x.agenda.slice(0, 90)}${x.agenda.length > 90 ? "…" : ""}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground px-4 py-3 text-sm sm:px-5">
                No sessions yet.
              </p>
            )}
            {coach && (
              <details className="border-t px-4 py-3 sm:px-5">
                <summary className="cursor-pointer text-sm font-medium">
                  Plan a session
                </summary>
                <div className="mt-3">
                  <PlanSessionForm
                    // Remount when focus areas change, so new ones start ticked.
                    key={active.map((f) => f.id).join()}
                    agentId={agentId}
                    focus={active.map((f) => ({
                      key: f.criterion_key,
                      label: f.label,
                    }))}
                    calls={toDiscuss.map((c) => ({
                      id: c.id,
                      label: c.original_filename,
                      detail: `${Math.round(Number(c.ev!.score_pct))}% · ${when(c.call_at)}${c.contact_reason ? ` · ${c.contact_reason}` : ""}`,
                    }))}
                    sessionHref={`/app/${org.slug}/coaching/sessions/{id}`}
                  />
                </div>
              </details>
            )}
          </section>

          <section className="bg-card rounded-xl border">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="flex items-center gap-2 font-medium">
                <MessageSquare className="size-4" aria-hidden /> Notes
              </h2>
              {coach && (
                <p className="text-muted-foreground text-sm">
                  Notes are shared with the agent unless you untick it.
                </p>
              )}
            </div>
            {coach && (
              <div className="border-b px-4 py-3 sm:px-5">
                <NoteForm agentId={agentId} />
              </div>
            )}
            {notes?.length ? (
              <ul className="divide-y">
                {notes.map((n) => (
                  <li key={n.id} className="px-4 py-3 sm:px-5">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap">
                        {n.body}
                      </p>
                      {coach &&
                        (n.author_id === user.id ||
                          can(role, "org.manage")) && (
                          <DeleteNoteButton noteId={n.id} />
                        )}
                    </div>
                    <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                      <span>
                        {nameOf(n.author_id)} · {when(n.created_at)}
                      </span>
                      {n.call_id && (
                        <Link
                          href={`/app/${org.slug}/calls/${n.call_id}`}
                          className="underline-offset-2 hover:underline"
                        >
                          {callName.get(n.call_id) ?? "On a call"}
                        </Link>
                      )}
                      {n.session_id && (
                        <Link
                          href={`/app/${org.slug}/coaching/sessions/${n.session_id}`}
                          className="underline-offset-2 hover:underline"
                        >
                          From a session
                        </Link>
                      )}
                      {!n.shared_with_agent && (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="size-3" aria-hidden /> Private
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground px-4 py-3 text-sm sm:px-5">
                No notes yet.
              </p>
            )}
          </section>
        </div>

        {critRows.length > 0 && (
          <section className="bg-card rounded-xl border">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="font-medium">Criteria</h2>
              <p className="text-muted-foreground text-sm">
                Share of calls that fully met each one, most missed first
                {coach ? ", with the team's rate for comparison" : ""}.
              </p>
            </div>
            <ul className="divide-y">
              {critRows.map((c) => (
                <li
                  key={c.key}
                  className="grid gap-2 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,16rem)_7rem] sm:items-center sm:px-5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{c.label}</p>
                    <p className="text-muted-foreground text-xs">
                      {c.applicable - c.met} of {c.applicable} not fully met
                    </p>
                  </div>
                  <ShareBar value={c.rate} />
                  <p className="text-muted-foreground text-xs sm:text-right">
                    {coach && c.team != null
                      ? `Team ${Math.round(c.team)}%`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {toDiscuss.length > 0 && (
          <section className="bg-card rounded-xl border">
            <div className="border-b px-4 py-3 sm:px-5">
              <h2 className="font-medium">Lowest-scoring recent calls</h2>
              <p className="text-muted-foreground text-sm">
                Good ones to listen to together.
              </p>
            </div>
            <ul className="divide-y">
              {toDiscuss.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center gap-3 px-4 py-2.5 sm:px-5"
                >
                  <Link
                    href={`/app/${org.slug}/calls/${c.id}`}
                    className="min-w-0 flex-1 truncate text-sm font-medium underline-offset-2 hover:underline"
                  >
                    {c.original_filename}
                  </Link>
                  {c.contact_reason && (
                    <span className="text-muted-foreground hidden truncate text-xs sm:inline">
                      {c.contact_reason}
                    </span>
                  )}
                  <span className="text-muted-foreground text-xs whitespace-nowrap">
                    {when(c.call_at)}
                  </span>
                  <span
                    className={cn(
                      "w-12 text-right text-sm tabular-nums",
                      c.ev!.passed ? "text-pass" : "text-alert",
                    )}
                  >
                    {Math.round(Number(c.ev!.score_pct))}%
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </PageBody>
    </>
  );
}
