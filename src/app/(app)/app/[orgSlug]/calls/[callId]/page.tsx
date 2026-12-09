import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CircleAlert,
  CircleDashed,
  Clock,
  GraduationCap,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { formatBytes, formatDuration } from "@/lib/calls/files";
import { talkTime } from "@/lib/calls/segments";
import { PageBody, PageHeader } from "@/components/app/page-header";
import {
  AUDIT_REASON,
  CallStatusBadge,
  IN_PROGRESS,
  languageName,
  SOURCE_LABEL,
} from "@/components/app/call-status";
import { AutoRefresh } from "@/components/app/auto-refresh";
import {
  AgentSelect,
  AuditCallButton,
  DeleteCallButton,
  GradeCallButton,
  RetryCallButton,
  SwapSpeakersButton,
} from "../call-buttons";
import { TranscriptPlayer } from "./transcript-player";
import { DeleteNoteButton, NoteForm } from "../../coaching/coaching-forms";
import { ScorePanel, type DisputeView, type ScoreSection } from "./score-panel";
import { ReviewForm } from "./review-form";
import { ReviewButtons } from "./review-buttons";
import { definitionSchema } from "@/lib/scorecards/definition";
import { orgPeople } from "@/lib/reviews/people";
import {
  REVIEW_REASON_LABEL,
  REVIEW_REASON_PRIORITY,
} from "@/lib/reviews/review";
import type { Segment } from "@/lib/providers/transcription/types";
import type { CallStatus } from "@/lib/supabase/database.types";

export const metadata = { title: "Call" };

const SENTIMENT_LABEL = {
  positive: "Left happy",
  neutral: "Neutral",
  negative: "Left unhappy",
} as const;

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Nairobi",
});

export default async function CallPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; callId: string }>;
  searchParams: Promise<{ review?: string }>;
}) {
  const { orgSlug, callId } = await params;
  const { review } = await searchParams;
  const { organization: org, role } = await requireOrg(orgSlug);
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();

  const supabase = await createClient();
  const { data: call } = await supabase
    .from("calls")
    .select("*, agent:agents(id, display_name, user_id)")
    .eq("id", callId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!call) notFound();

  const [{ data: transcript }, { data: agents }] = await Promise.all([
    supabase
      .from("transcripts")
      .select("segments, language_code, words_count, redacted, warnings, model")
      .eq("call_id", call.id)
      .maybeSingle(),
    can(role, "calls.upload")
      ? supabase
          .from("agents")
          .select("id, display_name")
          .eq("org_id", org.id)
          .eq("archived", false)
          .order("display_name")
      : Promise.resolve({ data: null }),
  ]);

  // The score that counts; older calls without one fall back to the latest score.
  const { data: evaluation } = call.final_evaluation_id
    ? await supabase
        .from("evaluations")
        .select("*")
        .eq("id", call.final_evaluation_id)
        .maybeSingle()
    : await supabase
        .from("evaluations")
        .select("*")
        .eq("call_id", call.id)
        .neq("kind", "calibration")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
  const [{ data: scores }, { data: version }] = evaluation
    ? await Promise.all([
        supabase
          .from("criterion_scores")
          .select("*")
          .eq("evaluation_id", evaluation.id),
        supabase
          .from("scorecard_versions")
          .select("version, definition, pass_threshold, scorecard_id")
          .eq("id", evaluation.scorecard_version_id)
          .maybeSingle(),
      ])
    : [{ data: null }, { data: null }];
  const { data: scorecard } = version
    ? await supabase
        .from("scorecards")
        .select("name")
        .eq("id", version.scorecard_id)
        .maybeSingle()
    : { data: null };
  const def = definitionSchema.safeParse(version?.definition);

  const canGrade = can(role, "reviews.score");
  const agentRow = call.agent as unknown as {
    id: string;
    display_name: string;
    user_id: string | null;
  } | null;
  const isOwnCall = role === "agent" && agentRow?.user_id === user.id;
  const [{ data: disputeRows }, { data: queueRows }, people, { data: aiEval }] =
    await Promise.all([
      evaluation
        ? supabase
            .from("disputes")
            .select("*")
            .eq("call_id", call.id)
            .order("created_at")
        : Promise.resolve({ data: [] }),
      canGrade
        ? supabase
            .from("review_queue_items")
            .select("reason")
            .eq("call_id", call.id)
            .eq("status", "open")
        : Promise.resolve({ data: [] }),
      evaluation ? orgPeople(org.id) : Promise.resolve([]),
      evaluation?.kind === "human"
        ? supabase
            .from("evaluations")
            .select("score_pct")
            .eq("call_id", call.id)
            .eq("kind", "ai")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const canCoach = can(role, "coaching.manage") && !!agentRow;
  const { data: coachingNotes } =
    canCoach || isOwnCall
      ? await supabase
          .from("coaching_notes")
          .select("id, body, author_id, shared_with_agent, created_at")
          .eq("call_id", call.id)
          .order("created_at")
      : { data: [] };
  const noteAuthors =
    coachingNotes?.length && !people.length ? await orgPeople(org.id) : people;
  const authorName = new Map(noteAuthors.map((p) => [p.id, p.name]));
  const disputesByKey = new Map<string, DisputeView[]>();
  for (const d of disputeRows ?? []) {
    const view: DisputeView = {
      id: d.id,
      comment: d.comment,
      status: d.status,
      resolution: d.resolution,
      by: (d.raised_by && nameOf.get(d.raised_by)) || "The agent",
      mine: d.raised_by === user.id,
      current: d.evaluation_id === evaluation?.id,
    };
    // Settled disputes on an earlier score stay visible; open ones there were settled
    // by the review that replaced it.
    if (!view.current && d.status === "open") continue;
    disputesByKey.set(d.criterion_key, [
      ...(disputesByKey.get(d.criterion_key) ?? []),
      view,
    ]);
  }
  const openDisputes = (disputeRows ?? [])
    .filter((d) => d.status === "open" && d.evaluation_id === evaluation?.id)
    .map((d) => ({
      id: d.id,
      criterionKey: d.criterion_key,
      comment: d.comment,
      by: (d.raised_by && nameOf.get(d.raised_by)) || "The agent",
    }));
  const queueReasons = [...new Set((queueRows ?? []).map((q) => q.reason))].sort(
    (a, b) => REVIEW_REASON_PRIORITY[a] - REVIEW_REASON_PRIORITY[b],
  );
  const reviewing =
    review === "1" && canGrade && !!evaluation && def.success && !!version;

  const scoreByKey = new Map((scores ?? []).map((r) => [r.criterion_key, r]));
  const scoreSections: ScoreSection[] = def.success
    ? def.data.sections.map((sec) => ({
        title: sec.title,
        rows: sec.criteria.flatMap((c) => {
          const r = scoreByKey.get(c.key);
          return r
            ? [
                {
                  key: c.key,
                  label: c.label,
                  critical: c.critical,
                  score: Number(r.score),
                  max: Number(r.max_score),
                  verdict: r.verdict,
                  reasoning: r.reasoning,
                  evidence: r.evidence,
                  startMs: r.start_ms,
                  needsReview: r.needs_review,
                  aiVerdict: r.ai_verdict,
                  disputes: disputesByKey.get(c.key),
                },
              ]
            : [];
        }),
      }))
    : [];
  const status = call.status as CallStatus;
  const awaitingGrade =
    status === "transcribed" &&
    !call.grading_error &&
    !!call.transcribed_at &&
    Date.now() - Date.parse(call.transcribed_at) < 3 * 60_000;
  const segments = (transcript?.segments ?? []) as unknown as Segment[];
  const talk = talkTime(segments);
  const talkTotal = talk.agent + talk.customer;
  const agentShare = talkTotal
    ? Math.round((talk.agent / talkTotal) * 100)
    : null;
  const agent = agentRow;
  const listHref = `/app/${org.slug}/calls`;

  return (
    <>
      <AutoRefresh
        active={IN_PROGRESS.includes(status) || awaitingGrade}
        seconds={6}
      />
      <PageHeader
        title={<span className="break-all">{call.original_filename}</span>}
        description={
          <Link
            href={listHref}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="size-3.5" /> All calls
          </Link>
        }
        actions={
          <>
            <CallStatusBadge status={status} />
            {can(role, "org.manage") && (
              <DeleteCallButton callId={call.id} listHref={listHref} />
            )}
          </>
        }
      />
      <PageBody className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <section
          aria-labelledby="transcript-heading"
          className="order-2 grid min-w-0 content-start gap-4 lg:order-1"
        >
          {status === "grading" || awaitingGrade ? (
            <div className="bg-card text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              Grading against your scorecard. This page updates on its own.
            </div>
          ) : status === "transcribed" ? (
            <div className="bg-review-soft text-review grid gap-3 rounded-xl p-4 text-sm">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>{call.grading_error ?? "This call hasn't been graded yet."}</span>
              </p>
              {canGrade && (
                <div>
                  <GradeCallButton callId={call.id} />
                </div>
              )}
            </div>
          ) : null}
          {reviewing && evaluation && def.success && version ? (
            <ReviewForm
              orgSlug={org.slug}
              callId={call.id}
              target={{ kind: "review", baseEvaluationId: evaluation.id }}
              baseLabel={evaluation.kind === "ai" ? "the AI" : "the last reviewer"}
              definition={def.data}
              passThreshold={Number(version.pass_threshold)}
              base={(scores ?? []).map((s) => ({
                key: s.criterion_key,
                verdict: s.verdict,
                score: Number(s.score),
                reasoning: s.reasoning,
                evidence: s.evidence,
                start_ms: s.start_ms,
                end_ms: s.end_ms,
              }))}
              summary={evaluation.kind === "human" ? evaluation.summary : null}
              disputes={openDisputes}
            />
          ) : evaluation && status !== "grading" && (
            <>
              <ScorePanel
                callId={call.id}
                reviewed={evaluation.kind === "human"}
                acknowledgedAt={evaluation.acknowledged_at}
                agent={isOwnCall ? { canDispute: true } : undefined}
                pct={Number(evaluation.score_pct)}
                total={Number(evaluation.total_score)}
                max={Number(evaluation.max_score)}
                passed={evaluation.passed}
                autoFailed={evaluation.auto_failed}
                needsReview={evaluation.needs_review}
                passThreshold={Number(version?.pass_threshold ?? 0)}
                summary={evaluation.summary}
                sections={scoreSections}
                provenance={[
                  evaluation.kind === "ai"
                    ? "Graded by AI"
                    : `Reviewed by ${(evaluation.evaluator_id && nameOf.get(evaluation.evaluator_id)) || "a reviewer"}`,
                  aiEval ? `AI scored ${Number(aiEval.score_pct)}%` : null,
                  scorecard ? `${scorecard.name} v${version?.version}` : null,
                  evaluation.kind === "ai" ? evaluation.model : null,
                  dateFmt.format(new Date(evaluation.created_at)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
              {canGrade && status !== "transcribed" && (
                <div className="flex flex-wrap items-center gap-2">
                  <ReviewButtons
                    orgSlug={org.slug}
                    callId={call.id}
                    queued={queueReasons.map((r) => REVIEW_REASON_LABEL[r])}
                    dismissable={queueReasons.some((r) => r !== "dispute")}
                  />
                  {evaluation.kind === "ai" && (
                    <GradeCallButton callId={call.id} again />
                  )}
                </div>
              )}
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="transcript-heading" className="font-medium">
              Transcript
            </h2>
            {transcript && can(role, "reviews.score") && (
              <SwapSpeakersButton callId={call.id} />
            )}
          </div>

          {status === "failed" ? (
            <div className="bg-alert-soft text-alert grid gap-3 rounded-xl p-4 text-sm">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {call.failure_reason ?? "This call couldn't be processed."}
                </span>
              </p>
              {can(role, "calls.upload") &&
                !call.audio_deleted_at &&
                (call.storage_path || call.source !== "upload") && (
                  <div>
                    <RetryCallButton callId={call.id} />
                  </div>
                )}
            </div>
          ) : status === "not_sampled" ? (
            <NotAuditedNotice
              reason={call.audit_reason}
              expiresAt={call.audio_expires_at}
              audioGone={Boolean(call.audio_deleted_at)}
              canAudit={can(role, "calls.upload")}
              callId={call.id}
            />
          ) : !transcript ? (
            <div className="bg-card text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed p-6 text-sm">
              {status === "queued" ? (
                <Clock className="size-4" />
              ) : (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              )}
              {status === "queued"
                ? "Waiting to be transcribed. This page updates on its own."
                : "Transcribing. Most calls are ready within a few minutes; this page updates on its own."}
            </div>
          ) : (
            <>
              {transcript.warnings.length > 0 && (
                <ul className="bg-review-soft text-review grid gap-1 rounded-lg px-3 py-2 text-sm">
                  {transcript.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <TranscriptPlayer
                callId={call.id}
                segments={segments}
                audioAvailable={
                  Boolean(call.storage_path) && !call.audio_deleted_at
                }
                durationMs={call.duration_ms}
              />
            </>
          )}
        </section>

        <aside className="order-1 grid content-start gap-5 text-sm lg:order-2">
          <dl className="bg-card grid gap-3 rounded-xl border p-4">
            <Item label="Agent">
              {agents ? (
                <AgentSelect
                  callId={call.id}
                  agentId={agent?.id ?? null}
                  agents={agents}
                />
              ) : (
                (agent?.display_name ?? "Unassigned")
              )}
            </Item>
            <Item label="Call time">
              {call.occurred_at
                ? dateFmt.format(new Date(call.occurred_at))
                : "—"}
            </Item>
            <Item label="Length">{formatDuration(call.duration_ms)}</Item>
            <Item label="Direction">
              {call.direction
                ? call.direction === "inbound"
                  ? "Inbound"
                  : "Outbound"
                : "—"}
            </Item>
            <Item label="Language">
              {transcript?.language_code
                ? languageName(transcript.language_code)
                : "—"}
            </Item>
            {call.contact_reason && <Item label="Reason">{call.contact_reason}</Item>}
            {call.customer_sentiment && (
              <Item label="Customer">
                {SENTIMENT_LABEL[call.customer_sentiment]}
              </Item>
            )}
            {agentShare !== null && (
              <Item label="Talk time">
                <span className="grid gap-1.5">
                  <span
                    className="bg-muted flex h-1.5 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <span
                      className="bg-brand-ink h-full"
                      style={{ width: `${agentShare}%` }}
                    />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    Agent {agentShare}% · Customer {100 - agentShare}%
                  </span>
                </span>
              </Item>
            )}
          </dl>
          {(canCoach || (coachingNotes?.length ?? 0) > 0) && (
            <section className="bg-card grid gap-3 rounded-xl border p-4">
              <h2 className="flex items-center gap-2 font-medium">
                <GraduationCap className="size-4" aria-hidden /> Coaching notes
              </h2>
              {coachingNotes?.length ? (
                <ul className="grid gap-3">
                  {coachingNotes.map((n) => (
                    <li key={n.id} className="grid gap-1">
                      <div className="flex items-start gap-1">
                        <p className="min-w-0 flex-1 whitespace-pre-wrap">{n.body}</p>
                        {canCoach &&
                          (n.author_id === user.id || can(role, "org.manage")) && (
                            <DeleteNoteButton noteId={n.id} />
                          )}
                      </div>
                      <p className="text-muted-foreground text-xs">
                        {n.author_id === user.id
                          ? "You"
                          : (authorName.get(n.author_id ?? "") ?? "Coach")}{" "}
                        · {dateFmt.format(new Date(n.created_at))}
                        {!n.shared_with_agent && " · Private"}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-xs">
                  Leave a note for {agentRow?.display_name ?? "the agent"} about this call.
                </p>
              )}
              {canCoach && <NoteForm agentId={agentRow!.id} callId={call.id} compact />}
            </section>
          )}
          <dl className="text-muted-foreground grid gap-2 px-1 text-xs">
            <Item label={call.source === "upload" ? "Uploaded" : "Received"}>
              {dateFmt.format(new Date(call.created_at))}
            </Item>
            <Item label="Source">
              {SOURCE_LABEL[call.source] ?? call.source}
              {call.external_ref ? ` · ${call.external_ref}` : ""}
            </Item>
            {call.audit_reason && call.audited && (
              <Item label="Audited">
                {AUDIT_REASON[call.audit_reason] ?? call.audit_reason}
              </Item>
            )}
            {call.queue && <Item label="Queue">{call.queue}</Item>}
            <Item label="File">
              {call.file_size ? formatBytes(call.file_size) : "—"}
              {call.audio_channels
                ? ` · ${call.audio_channels === 1 ? "mono" : `${call.audio_channels} channels`}`
                : ""}
            </Item>
            {transcript && (
              <Item label="Transcript">
                {transcript.words_count.toLocaleString("en")} words
                {transcript.redacted && (
                  <span className="text-pass ml-1 inline-flex items-center gap-1">
                    <ShieldCheck className="size-3" /> personal details redacted
                  </span>
                )}
              </Item>
            )}
          </dl>
        </aside>
      </PageBody>
    </>
  );
}

function NotAuditedNotice({
  reason,
  expiresAt,
  audioGone,
  canAudit,
  callId,
}: {
  reason: string | null;
  expiresAt: string | null;
  audioGone: boolean;
  canAudit: boolean;
  callId: string;
}) {
  const expired =
    audioGone || (expiresAt ? Date.parse(expiresAt) < Date.now() : false);
  return (
    <div className="bg-card grid gap-3 rounded-xl border border-dashed p-5 text-sm">
      <p className="flex items-start gap-2">
        <CircleDashed className="text-muted-foreground mt-0.5 size-4 shrink-0" />
        <span>
          <span className="font-medium">Not audited.</span>{" "}
          <span className="text-muted-foreground">
            {reason ? `${AUDIT_REASON[reason] ?? reason}. ` : ""}
            {expired
              ? "Its audio was kept for 7 days and has been removed."
              : expiresAt
                ? `Its audio is kept until ${dateFmt.format(new Date(expiresAt))}, so you can still audit it.`
                : "You can still audit it."}
          </span>
        </span>
      </p>
      {canAudit && !expired && (
        <div>
          <AuditCallButton callId={callId} />
        </div>
      )}
    </div>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[88px_1fr] items-center gap-2">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
