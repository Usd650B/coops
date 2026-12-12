import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { z } from "zod";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { criterionInfo, criterionLabel } from "@/lib/analytics/criteria";
import { orgPeople } from "@/lib/reviews/people";
import { sessionDate } from "@/lib/coaching/coaching";
import {
  EFFECT_DAYS,
  coachingEffect,
  recordState,
} from "@/lib/coaching/records";
import { orgTimeZone } from "@/lib/analytics/period";
import { addDays, localDay } from "@/lib/dates";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ActionList, EffectDetail, StateBadge } from "../../coaching-ui";
import {
  AcknowledgeSessionButton,
  ActionForm,
  CompleteSessionForm,
  DeleteNoteButton,
  NoteForm,
} from "../../coaching-forms";

export const metadata = { title: "Coaching session" };

const STATUS = {
  planned: { label: "Planned", className: "bg-review-soft text-review" },
  completed: { label: "Completed", className: "bg-pass-soft text-pass" },
  cancelled: {
    label: "Cancelled",
    className: "bg-muted text-muted-foreground",
  },
} as const;

function when(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function CoachingSessionPage({
  params,
}: {
  params: Promise<{ orgSlug: string; sessionId: string }>;
}) {
  const { orgSlug, sessionId } = await params;
  if (!z.string().uuid().safeParse(sessionId).success) notFound();
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  const supabase = await createClient();
  const { data: session } = await supabase
    .from("coaching_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!session) notFound();
  const coach = can(role, "coaching.manage");

  const [
    { data: agent },
    { data: calls },
    { data: notes },
    { data: focus },
    info,
    people,
    { data: actions },
    { data: effectRows },
  ] = await Promise.all([
    supabase
      .from("agents")
      .select("id, display_name, user_id")
      .eq("id", session.agent_id)
      .maybeSingle(),
    session.call_ids.length
      ? supabase
          .from("calls")
          .select(
            "id, original_filename, call_at, final_evaluation_id, contact_reason",
          )
          .in("id", session.call_ids)
      : Promise.resolve({ data: [] }),
    supabase
      .from("coaching_notes")
      .select("id, body, author_id, shared_with_agent, created_at")
      .eq("session_id", sessionId)
      .order("created_at"),
    supabase
      .from("coaching_focus_areas")
      .select("criterion_key, label")
      .eq("agent_id", session.agent_id)
      .in(
        "criterion_key",
        session.focus_keys.length ? session.focus_keys : ["-"],
      ),
    criterionInfo(org.id),
    orgPeople(org.id),
    supabase
      .from("coaching_actions")
      .select(
        "id, title, status, due_on, criterion_key, feedback, assigned_by, completed_at",
      )
      .eq("session_id", sessionId)
      .order("created_at")
      .limit(50),
    session.status === "completed"
      ? supabase.rpc("coaching_effect", {
          p_org: org.id,
          p_sessions: [session.id],
          p_days: EFFECT_DAYS,
        })
      : Promise.resolve({ data: [] }),
  ]);
  if (!agent) notFound();
  const today = localDay(orgTimeZone(org.country));
  const self = agent.user_id === user.id;

  const evalIds = (calls ?? []).flatMap((c) =>
    c.final_evaluation_id ? [c.final_evaluation_id] : [],
  );
  const { data: evals } = evalIds.length
    ? await supabase
        .from("evaluations")
        .select("id, score_pct, passed")
        .in("id", evalIds)
    : { data: [] };
  const evalById = new Map((evals ?? []).map((e) => [e.id, e]));
  const focusLabel = new Map(
    (focus ?? []).map((f) => [f.criterion_key, f.label]),
  );
  const personName = new Map(people.map((p) => [p.id, p.name]));
  const nameOf = (id: string | null) =>
    !id
      ? "Someone"
      : id === user.id
        ? "You"
        : (personName.get(id) ?? "A former member");
  const orderedCalls = session.call_ids
    .map((id) => (calls ?? []).find((c) => c.id === id))
    .filter((c) => c != null);
  const status = STATUS[session.status];
  const actionItems = (actions ?? []).map((a) => ({
    id: a.id,
    title: a.title,
    status: a.status,
    dueOn: a.due_on,
    area: a.criterion_key
      ? (focusLabel.get(a.criterion_key) ??
        criterionLabel(info, a.criterion_key))
      : null,
    feedback: a.feedback,
    assignedBy: a.assigned_by ? nameOf(a.assigned_by) : null,
    completedAt: a.completed_at,
  }));
  const state = recordState({
    status: session.status,
    scheduledFor: session.scheduled_for,
    actions: actionItems,
    today,
  });
  const effect = coachingEffect(effectRows?.[0], {
    completed: session.status === "completed",
    hasFocus: session.focus_keys.length > 0,
  });
  const areaOptions = [
    ...session.focus_keys.map((k) => ({
      key: k,
      label: focusLabel.get(k) ?? criterionLabel(info, k),
    })),
  ];

  return (
    <>
      <PageHeader
        title={`Coaching: ${agent.display_name}`}
        description={`${status.label} · ${
          session.status === "completed" && session.completed_at
            ? `held ${when(session.completed_at)}`
            : sessionDate(session.scheduled_for)
        } · with ${nameOf(session.coach_id)}`}
        actions={
          <Link
            href={`/app/${org.slug}/coaching/agents/${agent.id}`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
          >
            <ArrowLeft className="size-4" />{" "}
            {self && !coach ? "My coaching" : agent.display_name}
          </Link>
        }
      />
      <PageBody className="grid max-w-3xl gap-6">
        <section className="bg-card grid gap-4 rounded-xl border p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <h2 className="font-medium">Plan</h2>
            <StateBadge label={state.label} tone={state.tone} />
          </div>
          {session.agenda ? (
            <p className="text-sm whitespace-pre-wrap">{session.agenda}</p>
          ) : (
            <p className="text-muted-foreground text-sm">No agenda written.</p>
          )}
          {session.focus_keys.length > 0 && (
            <div>
              <h3 className="text-muted-foreground mb-1 text-xs font-medium">
                Focus areas
              </h3>
              <ul className="flex flex-wrap gap-1.5">
                {session.focus_keys.map((k) => (
                  <li key={k}>
                    <Badge className="bg-muted text-foreground">
                      {focusLabel.get(k) ?? criterionLabel(info, k)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {orderedCalls.length > 0 && (
            <div>
              <h3 className="text-muted-foreground mb-1 text-xs font-medium">
                Calls to listen to
              </h3>
              <ul className="divide-y rounded-lg border">
                {orderedCalls.map((c) => {
                  const ev = c.final_evaluation_id
                    ? evalById.get(c.final_evaluation_id)
                    : null;
                  return (
                    <li
                      key={c.id}
                      className="flex items-center gap-3 px-3 py-2"
                    >
                      <Link
                        href={`/app/${org.slug}/calls/${c.id}`}
                        className="min-w-0 flex-1 truncate text-sm font-medium underline-offset-2 hover:underline"
                      >
                        {c.original_filename}
                      </Link>
                      <span className="text-muted-foreground text-xs">
                        {when(c.call_at)}
                      </span>
                      {ev && (
                        <span
                          className={cn(
                            "w-12 text-right text-sm tabular-nums",
                            ev.passed ? "text-pass" : "text-alert",
                          )}
                        >
                          {Math.round(Number(ev.score_pct))}%
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {session.status === "completed" && (
          <section className="bg-card grid gap-3 rounded-xl border p-4 sm:p-5">
            <h2 className="font-medium">What you agreed</h2>
            <p className="text-sm whitespace-pre-wrap">{session.outcome}</p>
            {session.acknowledged_at ? (
              <p className="text-pass flex items-center gap-1.5 text-sm">
                <CheckCircle2 className="size-4" aria-hidden />
                {self ? "You" : agent.display_name} read this on{" "}
                {when(session.acknowledged_at)}.
              </p>
            ) : self ? (
              <div>
                <AcknowledgeSessionButton sessionId={session.id} />
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                The agent hasn&apos;t read this yet.
              </p>
            )}
          </section>
        )}

        {coach && session.status === "planned" && (
          <section className="bg-card rounded-xl border p-4 sm:p-5">
            <CompleteSessionForm sessionId={session.id} />
          </section>
        )}

        <section
          className="bg-card rounded-xl border"
          aria-labelledby="actions-heading"
        >
          <div className="border-b px-4 py-3 sm:px-5">
            <h2 id="actions-heading" className="font-medium">
              Improvement actions
            </h2>
            <p className="text-muted-foreground text-sm">
              What {self && !coach ? "you" : agent.display_name} agreed to do,
              by when.
            </p>
          </div>
          <ActionList
            actions={actionItems}
            today={today}
            coach={coach}
            empty="No actions assigned in this session yet."
          />
          {coach && session.status !== "cancelled" && (
            <div className="border-t px-4 py-3 sm:px-5">
              <ActionForm
                agentId={agent.id}
                sessionId={session.id}
                areas={areaOptions}
                defaultDue={addDays(today, 14)}
              />
            </div>
          )}
        </section>

        {session.status !== "cancelled" && (
          <section className="bg-card grid gap-3 rounded-xl border p-4 sm:p-5">
            <div>
              <h2 className="font-medium">Before and after</h2>
              <p className="text-muted-foreground text-sm">
                The agent&apos;s audited calls in the {EFFECT_DAYS} days before
                and after the session
                {session.focus_keys.length
                  ? ", on its focus criteria and overall"
                  : ""}
                .
              </p>
            </div>
            <EffectDetail
              effect={effect}
              hasFocus={session.focus_keys.length > 0}
            />
          </section>
        )}

        <section className="bg-card rounded-xl border">
          <h2 className="border-b px-4 py-3 font-medium sm:px-5">
            Notes from this session
          </h2>
          {notes?.length ? (
            <ul className="divide-y">
              {notes.map((n) => (
                <li key={n.id} className="px-4 py-3 sm:px-5">
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap">
                      {n.body}
                    </p>
                    {coach &&
                      (n.author_id === user.id || can(role, "org.manage")) && (
                        <DeleteNoteButton noteId={n.id} />
                      )}
                  </div>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {nameOf(n.author_id)} · {when(n.created_at)}
                    {!n.shared_with_agent && " · Private"}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-3 text-sm sm:px-5">
              No notes yet.
            </p>
          )}
          {coach && session.status !== "cancelled" && (
            <div className="border-t px-4 py-3 sm:px-5">
              <NoteForm agentId={agent.id} sessionId={session.id} compact />
            </div>
          )}
        </section>
      </PageBody>
    </>
  );
}
