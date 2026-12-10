import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleDashed,
  Loader2,
} from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { cn } from "@/lib/utils";
import { formatBytes, formatDuration } from "@/lib/calls/files";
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
} from "../call-buttons";
import { CallAudio } from "./call-audio";
import { ScorePanel, type ScoreSection } from "./score-panel";
import { definitionSchema } from "@/lib/scorecards/definition";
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

/**
 * One call: where it is in the three steps (received → prepared → scored) and its score.
 * The transcript is kept on the server for scoring and is never shown, and neither are the
 * quotes the AI cites; each check shows its verdict, points and a written reason.
 */
export default async function CallPage({
  params,
}: {
  params: Promise<{ orgSlug: string; callId: string }>;
}) {
  const { orgSlug, callId } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();

  const supabase = await createClient();
  const { data: call } = await supabase
    .from("calls")
    .select("*, agent:agents(id, display_name)")
    .eq("id", callId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!call) notFound();

  const { data: agents } = can(role, "calls.upload")
    ? await supabase
        .from("agents")
        .select("id, display_name")
        .eq("org_id", org.id)
        .eq("archived", false)
        .order("display_name")
    : { data: null };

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
          .select(
            "criterion_key, score, max_score, verdict, reasoning, needs_review, ai_verdict, source, requirement",
          )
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
  const agent = call.agent as unknown as {
    id: string;
    display_name: string;
  } | null;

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
                  source: r.source,
                  requirement: r.requirement,
                  evidence: null,
                  startMs: null,
                  needsReview: r.needs_review,
                  aiVerdict: r.ai_verdict,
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
  const listHref = `/app/${org.slug}/calls`;
  const audioAvailable = Boolean(call.storage_path) && !call.audio_deleted_at;

  const prepared =
    !!call.transcribed_at ||
    ["transcribed", "grading", "scored", "needs_review"].includes(status);
  const scored = status === "scored" || status === "needs_review";
  const steps: Step[] = [
    {
      title: call.source === "upload" ? "Uploaded" : "Received",
      body:
        call.source === "upload"
          ? "The recording is in encrypted storage."
          : `Collected from ${SOURCE_LABEL[call.source] ?? call.source}.`,
      state: status === "uploading" ? "active" : "done",
    },
    {
      title: "Prepared",
      body: "Speakers separated (agent and customer) and the call transcribed for scoring.",
      state: prepared
        ? "done"
        : status === "failed"
          ? "failed"
          : status === "queued" || status === "transcribing"
            ? "active"
            : "waiting",
    },
    {
      title: "Scored",
      body: "Graded against your scorecard and your reference documents.",
      state: scored
        ? "done"
        : status === "grading" || awaitingGrade
          ? "active"
          : status === "transcribed" && call.grading_error
            ? "failed"
            : "waiting",
    },
  ];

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
          aria-label="Call progress and score"
          className="order-2 grid min-w-0 content-start gap-5 lg:order-1"
        >
          {status !== "not_sampled" && <CallSteps steps={steps} />}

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
          ) : status === "transcribed" && !awaitingGrade ? (
            <div className="bg-review-soft text-review grid gap-3 rounded-xl p-4 text-sm">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {call.grading_error ??
                    (call.source === "upload"
                      ? "This call is prepared. Audit it to get its score."
                      : "This call hasn't been scored yet.")}
                </span>
              </p>
              {canGrade && (
                <div>
                  <GradeCallButton callId={call.id} />
                </div>
              )}
            </div>
          ) : null}

          {evaluation && scored && (
            <>
              <ScorePanel
                callId={call.id}
                reviewed={evaluation.kind === "human"}
                acknowledgedAt={evaluation.acknowledged_at}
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
                  evaluation.kind === "ai" ? "Scored by AI" : "Reviewed",
                  scorecard ? `${scorecard.name} v${version?.version}` : null,
                  dateFmt.format(new Date(evaluation.created_at)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
              {canGrade && evaluation.kind === "ai" && (
                <div>
                  <GradeCallButton callId={call.id} again />
                </div>
              )}
            </>
          )}

          {audioAvailable &&
            (status === "scored" ||
              status === "needs_review" ||
              status === "transcribed") && (
              <section aria-labelledby="audio-heading" className="grid gap-2">
                <h2 id="audio-heading" className="text-sm font-medium">
                  Recording
                </h2>
                <CallAudio callId={call.id} durationMs={call.duration_ms} />
              </section>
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
            {call.languages?.length > 0 && (
              <Item label="Language">
                {call.languages.map((l) => languageName(l)).join(", ")}
              </Item>
            )}
            {call.contact_reason && (
              <Item label="Reason">{call.contact_reason}</Item>
            )}
            {call.customer_sentiment && (
              <Item label="Customer">
                {SENTIMENT_LABEL[call.customer_sentiment]}
              </Item>
            )}
          </dl>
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
          </dl>
        </aside>
      </PageBody>
    </>
  );
}

type Step = {
  title: string;
  body: string;
  state: "done" | "active" | "waiting" | "failed";
};

/** The three steps every call goes through. */
function CallSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="bg-card grid gap-0 rounded-xl border p-2 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex items-start gap-3 rounded-lg p-3">
          <span
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full text-xs font-medium",
              s.state === "done" && "bg-pass-soft text-pass",
              s.state === "active" && "bg-accent text-accent-foreground",
              s.state === "waiting" && "bg-muted text-muted-foreground",
              s.state === "failed" && "bg-alert-soft text-alert",
            )}
            aria-hidden="true"
          >
            {s.state === "done" ? (
              <Check className="size-3.5" />
            ) : s.state === "active" ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : s.state === "failed" ? (
              <CircleAlert className="size-3.5" />
            ) : (
              i + 1
            )}
          </span>
          <span className="grid gap-0.5">
            <span className="text-sm font-medium">
              {s.title}
              <span className="sr-only">
                {" "}
                (
                {s.state === "done"
                  ? "done"
                  : s.state === "active"
                    ? "in progress"
                    : s.state === "failed"
                      ? "needs attention"
                      : "waiting"}
                )
              </span>
            </span>
            <span className="text-muted-foreground text-xs leading-relaxed">
              {s.body}
            </span>
          </span>
        </li>
      ))}
    </ol>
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
