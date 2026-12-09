import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CircleCheck, CircleDashed } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { orgPeople } from "@/lib/reviews/people";
import { calibrationBasis } from "@/lib/reviews/calibration-data";
import {
  computeCalibration,
  type CalibrationCallInput,
} from "@/lib/reviews/calibration";
import { allCriteria, definitionSchema } from "@/lib/scorecards/definition";
import type { CriterionVerdict } from "@/lib/supabase/database.types";
import { VERDICT } from "@/components/app/verdict";
import { SessionActions } from "./session-actions";

export const metadata = { title: "Calibration session" };

const dayFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Nairobi",
});
const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);

export default async function CalibrationSessionPage({
  params,
}: {
  params: Promise<{ orgSlug: string; sessionId: string }>;
}) {
  const { orgSlug, sessionId } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "reviews.score") || !/^[0-9a-f-]{36}$/i.test(sessionId))
    notFound();
  const user = await requireUser();
  const manager = can(role, "scorecards.manage");
  // Read with the service role: calibration scores are private to each reviewer in RLS,
  // and this page decides what to show (counts while open, everything once closed).
  const admin = createAdminClient();
  const { data: session } = await admin
    .from("calibration_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!session) notFound();

  const [{ data: links }, { data: parts }, { data: evals }, people] =
    await Promise.all([
      admin
        .from("calibration_calls")
        .select("call_id, position")
        .eq("session_id", sessionId)
        .order("position"),
      admin
        .from("calibration_participants")
        .select("user_id")
        .eq("session_id", sessionId),
      admin
        .from("evaluations")
        .select("id, call_id, evaluator_id, score_pct")
        .eq("calibration_session_id", sessionId)
        .eq("kind", "calibration"),
      orgPeople(org.id),
    ]);
  const participantIds = (parts ?? []).map((p) => p.user_id);
  const isParticipant = participantIds.includes(user.id);
  if (!manager && !isParticipant) notFound();

  const callIds = (links ?? []).map((l) => l.call_id);
  const { data: calls } = callIds.length
    ? await admin
        .from("calls")
        .select("id, original_filename, agent_id")
        .in("id", callIds)
    : { data: [] };
  const agentIds = [
    ...new Set((calls ?? []).flatMap((c) => (c.agent_id ? [c.agent_id] : []))),
  ];
  const { data: agents } = agentIds.length
    ? await admin.from("agents").select("id, display_name").in("id", agentIds)
    : { data: [] };
  const callById = new Map((calls ?? []).map((c) => [c.id, c]));
  const agentById = new Map((agents ?? []).map((a) => [a.id, a.display_name]));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const done = new Set((evals ?? []).map((e) => `${e.call_id}:${e.evaluator_id}`));
  const myDone = callIds.filter((c) => done.has(`${c}:${user.id}`)).length;
  const closed = session.status === "closed";
  const href = (callId: string) =>
    `/app/${org.slug}/calibration/${sessionId}/${callId}`;
  const nextToScore = callIds.find((c) => !done.has(`${c}:${user.id}`));

  return (
    <>
      <PageHeader
        title={session.name}
        description={
          <Link
            href={`/app/${org.slug}/calibration`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="size-3.5" /> All sessions
          </Link>
        }
        actions={
          <>
            <Badge variant={closed ? "outline" : "secondary"}>
              {closed ? "Results ready" : "Open"}
            </Badge>
            {manager && (
              <SessionActions
                sessionId={sessionId}
                status={session.status}
                listHref={`/app/${org.slug}/calibration`}
              />
            )}
          </>
        }
      />
      <PageBody className="grid gap-8">
        {session.notes && (
          <p className="text-muted-foreground prose-measure text-sm whitespace-pre-line">
            {session.notes}
          </p>
        )}

        {!closed && (
          <section aria-labelledby="todo-heading" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="todo-heading" className="font-medium">
                {isParticipant
                  ? `Your scores: ${myDone} of ${callIds.length}`
                  : "Calls in this session"}
                {session.due_at && (
                  <span className="text-muted-foreground ml-2 text-sm font-normal">
                    score by {dayFmt.format(new Date(session.due_at))}
                  </span>
                )}
              </h2>
              {isParticipant && nextToScore && (
                <Button asChild>
                  <Link href={href(nextToScore)}>Score the next call</Link>
                </Button>
              )}
            </div>
            <ul className="bg-card divide-y rounded-xl border">
              {callIds.map((id) => {
                const c = callById.get(id);
                const mine = done.has(`${id}:${user.id}`);
                const count = participantIds.filter((p) => done.has(`${id}:${p}`)).length;
                return (
                  <li key={id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    {isParticipant &&
                      (mine ? (
                        <CircleCheck className="text-pass size-4" aria-label="Scored" />
                      ) : (
                        <CircleDashed
                          className="text-muted-foreground size-4"
                          aria-label="Not scored yet"
                        />
                      ))}
                    <div className="grid min-w-0 flex-1">
                      <span className="truncate text-sm">
                        {c?.original_filename ?? "Call"}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {(c?.agent_id && agentById.get(c.agent_id)) || "No agent"} ·{" "}
                        {count} of {participantIds.length} reviewers scored
                      </span>
                    </div>
                    {isParticipant && (
                      <Button size="sm" variant={mine ? "ghost" : "outline"} asChild>
                        <Link href={href(id)}>{mine ? "Score again" : "Score"}</Link>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-muted-foreground text-sm">
              Scores stay hidden until{" "}
              {manager ? "you close the session" : "a QA lead closes the session"}.
              Reviewers:{" "}
              {participantIds
                .map((p) => {
                  const n = callIds.filter((c) => done.has(`${c}:${p}`)).length;
                  return `${nameOf.get(p) ?? "Reviewer"} ${n}/${callIds.length}`;
                })
                .join(" · ")}
            </p>
          </section>
        )}

        {closed && (
          <Results
            sessionId={sessionId}
            orgSlug={org.slug}
            callIds={callIds}
            callName={(id) => callById.get(id)?.original_filename ?? "Call"}
            nameOf={nameOf}
            evals={evals ?? []}
          />
        )}
      </PageBody>
    </>
  );
}

async function Results({
  orgSlug,
  callIds,
  callName,
  nameOf,
  evals,
}: {
  sessionId: string;
  orgSlug: string;
  callIds: string[];
  callName: (id: string) => string;
  nameOf: Map<string, string>;
  evals: { id: string; call_id: string; evaluator_id: string | null; score_pct: number }[];
}) {
  const admin = createAdminClient();
  const { data: scores } = evals.length
    ? await admin
        .from("criterion_scores")
        .select("evaluation_id, criterion_key, verdict")
        .in(
          "evaluation_id",
          evals.map((e) => e.id),
        )
    : { data: [] };
  const verdictsOf = new Map<string, Record<string, CriterionVerdict>>();
  for (const s of scores ?? []) {
    const v = verdictsOf.get(s.evaluation_id) ?? {};
    v[s.criterion_key] = s.verdict;
    verdictsOf.set(s.evaluation_id, v);
  }

  const labels = new Map<string, string>();
  const keyOrder: string[] = [];
  const inputs: CalibrationCallInput[] = [];
  for (const callId of callIds) {
    const basis = await calibrationBasis(callId);
    const def = definitionSchema.safeParse(basis.version?.definition);
    if (def.success)
      for (const c of allCriteria(def.data))
        if (!labels.has(c.key)) {
          labels.set(c.key, c.label);
          keyOrder.push(c.key);
        }
    inputs.push({
      callId,
      reviews: evals
        .filter((e) => e.call_id === callId && e.evaluator_id)
        .map((e) => ({
          reviewerId: e.evaluator_id!,
          pct: Number(e.score_pct),
          verdicts: verdictsOf.get(e.id) ?? {},
        })),
      ai:
        basis.aiPct == null
          ? null
          : {
              pct: basis.aiPct,
              verdicts: Object.fromEntries(
                basis.aiScores.map((s) => [s.criterion_key, s.verdict]),
              ),
            },
    });
  }
  const r = computeCalibration(keyOrder, inputs);
  const reviewerIds = [...new Set(evals.flatMap((e) => (e.evaluator_id ? [e.evaluator_id] : [])))];

  if (!evals.length)
    return (
      <p className="text-muted-foreground text-sm">
        Nobody scored a call in this session, so there are no results.
      </p>
    );

  return (
    <section aria-labelledby="results-heading" className="grid gap-6">
      <h2 id="results-heading" className="sr-only">
        Results
      </h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Reviewers agreed"
          value={pct(r.agreement)}
          note="Average share of reviewers giving the most common verdict, per criterion"
        />
        <Stat
          label="AI matched the reviewers"
          value={pct(r.aiAgreement)}
          note="Criteria where the AI's verdict equals the reviewers' consensus"
        />
        <Stat
          label="Scores given"
          value={String(evals.length)}
          note={`${reviewerIds.length} reviewer${reviewerIds.length === 1 ? "" : "s"}, ${callIds.length} call${callIds.length === 1 ? "" : "s"}`}
        />
      </dl>

      {r.hardest.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-medium">Criteria read most differently</h3>
          <p className="text-muted-foreground text-sm">
            Worth discussing, and perhaps clearer guidance in the scorecard.
          </p>
          <ul className="bg-card divide-y rounded-xl border">
            {r.hardest.map((h) => (
              <li key={h.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex-1">{labels.get(h.key) ?? h.key}</span>
                <span className="text-muted-foreground tabular-nums">
                  {pct(h.agreement)} agreement
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2">
        <h3 className="font-medium">Reviewers</h3>
        <div className="bg-card overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium">Reviewer</th>
                <th className="px-4 py-2.5 font-medium">Calls scored</th>
                <th className="px-4 py-2.5 font-medium">Matched the consensus</th>
                <th className="px-4 py-2.5 font-medium">Compared with the group</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {r.reviewers.map((rv) => (
                <tr key={rv.reviewerId}>
                  <td className="px-4 py-2.5">{nameOf.get(rv.reviewerId) ?? "Reviewer"}</td>
                  <td className="px-4 py-2.5 tabular-nums">{rv.scored}</td>
                  <td className="px-4 py-2.5 tabular-nums">{pct(rv.agreement)}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {rv.avgDiff == null
                      ? "—"
                      : rv.avgDiff === 0
                        ? "Same on average"
                        : `${rv.avgDiff > 0 ? "+" : ""}${rv.avgDiff} points ${rv.avgDiff > 0 ? "more generous" : "stricter"}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-2">
        <h3 className="font-medium">Calls</h3>
        <ul className="grid gap-3">
          {r.calls.map((c) => (
            <li key={c.callId} className="bg-card rounded-xl border">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {callName(c.callId)}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    Reviewers{" "}
                    {c.minPct == null
                      ? "—"
                      : c.minPct === c.maxPct
                        ? `${c.minPct}%`
                        : `${c.minPct}–${c.maxPct}%`}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    AI {c.aiPct == null ? "—" : `${c.aiPct}%`}
                  </span>
                  <span className="tabular-nums">{pct(c.agreement)} agreement</span>
                </summary>
                <div className="overflow-x-auto border-t">
                  <table className="w-full text-xs">
                    <thead className="text-muted-foreground text-left">
                      <tr>
                        <th className="px-4 py-2 font-medium">Criterion</th>
                        {reviewerIds.map((id) => (
                          <th key={id} className="px-2 py-2 font-medium whitespace-nowrap">
                            {nameOf.get(id) ?? "Reviewer"}
                          </th>
                        ))}
                        <th className="px-2 py-2 font-medium">AI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {c.criteria.map((k) => (
                        <tr
                          key={k.key}
                          className={cn(k.agreement < 1 && Object.keys(k.verdicts).length > 1 && "bg-review-soft/40")}
                        >
                          <td className="px-4 py-2">{labels.get(k.key) ?? k.key}</td>
                          {reviewerIds.map((id) => (
                            <td key={id} className="px-2 py-2">
                              <VerdictMark v={k.verdicts[id]} />
                            </td>
                          ))}
                          <td className="px-2 py-2">
                            <VerdictMark
                              v={k.ai ?? undefined}
                              off={!!k.consensus && !!k.ai && k.ai !== k.consensus}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-muted-foreground px-4 py-2">
                    <Link
                      href={`/app/${orgSlug}/calls/${c.callId}`}
                      className="underline-offset-2 hover:underline"
                    >
                      Open the call
                    </Link>
                  </p>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function VerdictMark({ v, off }: { v?: CriterionVerdict; off?: boolean }) {
  if (!v) return <span className="text-muted-foreground">—</span>;
  const meta = VERDICT[v];
  const Icon = meta.icon;
  return (
    <span
      className={cn("inline-flex items-center gap-1", off && "font-medium underline")}
      title={meta.label}
    >
      <Icon className={cn("size-3.5", meta.className)} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{meta.label}</span>
    </span>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-card grid gap-1 rounded-xl border p-4">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="text-muted-foreground text-xs">{note}</dd>
    </div>
  );
}
