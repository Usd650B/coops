import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleDashed,
  ClipboardPen,
  FileText,
  Loader2,
} from "lucide-react";
import { can } from "@/lib/orgs/roles";
import { cn } from "@/lib/utils";
import { formatBytes, formatDuration } from "@/lib/calls/files";
import { orgTimeZone } from "@/lib/analytics/period";
import {
  areaPct,
  callComplianceOf,
  categoryScores,
  criticalFailuresOf,
  fmt,
  improvementsOf,
  momentsOf,
  seekParamMs,
  strengthsOf,
} from "@/lib/calls/audit-view";
import { Button } from "@/components/ui/button";
import { PageBody } from "@/components/app/page-header";
import {
  AUDIT_REASON,
  CallStatusBadge,
  IN_PROGRESS,
  languageName,
  SOURCE_LABEL,
} from "@/components/app/call-status";
import { CallComplianceBadge } from "@/components/app/compliance-badges";
import { AutoRefresh } from "@/components/app/auto-refresh";
import {
  AgentSelect,
  AuditCallButton,
  DeleteCallButton,
  GradeCallButton,
  RetryCallButton,
} from "../call-buttons";
import {
  DownloadRecordingButton,
  PlayRecordingButton,
  RecordingPanel,
} from "./recording";
import { CriteriaList } from "./score-panel";
import { ReviewForm } from "./review-form";
import {
  CategoryScoresPanel,
  CoachingPanel,
  CompliancePanel,
  CriticalFailuresPanel,
  DetailsPanel,
  HistoryPanel,
  ObservationsPanel,
  RESOLUTION_LABEL,
  ResultSummary,
  ReviewPanel,
  SENTIMENT_LABEL,
} from "./audit-panels";
import { Panel } from "@/components/app/panel";
import type { CallAudit } from "@/lib/calls/call-audit";
import type {
  CallStatus,
  OrganizationRow,
  OrgRole,
} from "@/lib/supabase/database.types";

/**
 * One call's audit workspace. Left: the recording, with every timed result marked along it.
 * Right: the evaluation (score, critical failures, review, category scores, compliance,
 * criteria, observations, coaching), the call's details and its full history. The transcript
 * stays on the server for scoring and is never shown; results link to their time instead.
 */
export function CallAuditWorkspace({
  audit,
  org,
  role,
  agents,
  search: sp,
}: {
  audit: CallAudit;
  org: Pick<OrganizationRow, "slug" | "country">;
  role: OrgRole;
  /** The organization's agents, for people who can change a call's agent. */
  agents: { id: string; display_name: string }[] | null;
  search: Record<string, string | string[] | undefined>;
}) {
  const { call, evaluation } = audit;
  const canUpload = can(role, "calls.upload");

  const canReview = can(role, "reviews.score");
  const canExport = can(role, "exports.create");
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: orgTimeZone(org.country),
  });
  const fmtDate = (iso: string) => dateFmt.format(new Date(iso));

  const status = call.status as CallStatus;
  const scored =
    (status === "scored" || status === "needs_review") && evaluation !== null;
  const awaitingGrade =
    status === "transcribed" &&
    !call.grading_error &&
    !!call.transcribed_at &&
    Date.now() - Date.parse(call.transcribed_at) < 3 * 60_000;
  const audioAvailable = Boolean(call.storage_path) && !call.audio_deleted_at;
  const definition = audit.scorecard?.definition ?? null;
  const reviewing =
    sp.review === "1" && scored && canReview && definition !== null;

  const base = `/app/${org.slug}/calls`;
  const callHref = `${base}/${call.id}`;
  const listHref = scored ? base : `${base}?list=waiting`;
  const shortId = call.id.slice(0, 8).toUpperCase();
  const name = call.external_ref ?? call.original_filename;

  const moments = scored ? momentsOf(audit.criteria, audit.findings) : [];
  const critical = scored
    ? criticalFailuresOf(audit.criteria, audit.findings)
    : [];
  const compliance = callComplianceOf(audit.findings);
  const categories = categoryScores(audit.criteria);
  const communication = areaPct(audit.criteria, "communication");

  const prepared =
    !!call.transcribed_at ||
    ["transcribed", "grading", "scored", "needs_review"].includes(status);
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
      body: "Graded against your scorecard, compliance rules and reference documents.",
      state: scored
        ? "done"
        : status === "grading" || awaitingGrade
          ? "active"
          : status === "transcribed" && call.grading_error
            ? "failed"
            : "waiting",
    },
  ];

  const unavailableReason = call.audio_deleted_at
    ? `The recording was removed on ${fmtDate(call.audio_deleted_at)}. Results still show where in the call they were found.`
    : status === "uploading"
      ? "The recording is still uploading."
      : "No recording is stored for this call.";

  const details = [
    {
      label: "Agent",
      value: agents ? (
        <AgentSelect
          callId={call.id}
          agentId={audit.agent?.id ?? null}
          agents={agents}
        />
      ) : (
        (audit.agent?.name ?? "Unassigned")
      ),
    },
    ...(audit.team
      ? [
          {
            label: "Team",
            value: audit.team.leader
              ? `${audit.team.name} · led by ${audit.team.leader}`
              : audit.team.name,
          },
        ]
      : []),
    { label: "Department", value: audit.department ?? "—" },
    {
      label: "Call time",
      value: call.occurred_at ? fmtDate(call.occurred_at) : "—",
    },
    { label: "Length", value: formatDuration(call.duration_ms) },
    {
      label: "Direction",
      value: call.direction
        ? call.direction === "inbound"
          ? "Inbound"
          : "Outbound"
        : "—",
    },
    {
      label: "Language",
      value: call.languages?.length
        ? call.languages.map((l) => languageName(l)).join(", ")
        : "—",
    },
    ...(call.contact_reason
      ? [{ label: "Reason for calling", value: call.contact_reason }]
      : []),
    {
      label: "Source",
      value: `${SOURCE_LABEL[call.source] ?? call.source}${call.external_ref ? ` · ${call.external_ref}` : ""}`,
    },
    {
      label: call.source === "upload" ? "Uploaded" : "Received",
      value: fmtDate(call.created_at),
    },
    ...(call.audit_reason && call.audited
      ? [
          {
            label: "Audited because",
            value: AUDIT_REASON[call.audit_reason] ?? call.audit_reason,
          },
        ]
      : []),
    ...(call.queue ? [{ label: "Queue", value: call.queue }] : []),
    {
      label: "File",
      value: [
        call.original_filename,
        call.file_size ? formatBytes(call.file_size) : null,
        call.audio_channels
          ? call.audio_channels === 1
            ? "mono"
            : `${call.audio_channels} channels`
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
    },
  ];

  const facts = [
    ...(call.customer_sentiment
      ? [
          {
            label: "Customer sentiment",
            value: SENTIMENT_LABEL[call.customer_sentiment],
          },
        ]
      : []),
    ...(evaluation?.resolution
      ? [
          {
            label: "Problem resolution",
            value: RESOLUTION_LABEL[evaluation.resolution],
          },
        ]
      : []),
    ...(communication != null
      ? [{ label: "Communication", value: `${fmt(communication)}%` }]
      : []),
  ];

  return (
    <>
      <AutoRefresh
        active={IN_PROGRESS.includes(status) || awaitingGrade}
        seconds={6}
      />

      <header className="grid gap-4 px-4 pt-5 pb-2 sm:px-6 lg:px-8">
        <Link
          href={listHref}
          className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-3.5" /> Call library
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 gap-1">
            <h1 className="text-xl font-semibold tracking-tight">
              Call {shortId}
            </h1>
            <p className="text-muted-foreground text-sm break-all">{name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {audioAvailable && <PlayRecordingButton />}
            {audioAvailable && canExport && (
              <DownloadRecordingButton callId={call.id} />
            )}
            {scored && canReview && !reviewing && definition && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`${callHref}?review=1`}>
                  <ClipboardPen /> Review evaluation
                </Link>
              </Button>
            )}
            {scored && canExport && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`${callHref}/report`}>
                  <FileText /> Export report
                </Link>
              </Button>
            )}
            {can(role, "org.manage") && (
              <DeleteCallButton callId={call.id} listHref={listHref} />
            )}
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3 border-t pt-3 text-sm">
          <HeaderFact label="Agent">
            {audit.agent?.name ?? "Unassigned"}
          </HeaderFact>
          <HeaderFact label="Call date">
            {fmtDate(call.occurred_at ?? call.created_at)}
          </HeaderFact>
          <HeaderFact label="Duration">
            <span className="tabular-nums">
              {formatDuration(call.duration_ms)}
            </span>
          </HeaderFact>
          <HeaderFact label="Department">{audit.department ?? "—"}</HeaderFact>
          {scored && evaluation ? (
            <>
              <HeaderFact label="QA score">
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    evaluation.passed ? "text-pass" : "text-alert",
                  )}
                >
                  {fmt(Number(evaluation.score_pct))}%
                </span>{" "}
                <span className="text-muted-foreground">
                  {evaluation.passed ? "Pass" : "Fail"}
                </span>
              </HeaderFact>
              <HeaderFact label="Compliance">
                <CallComplianceBadge compliance={compliance} />
              </HeaderFact>
            </>
          ) : (
            <HeaderFact label="Status">
              <CallStatusBadge status={status} />
            </HeaderFact>
          )}
        </dl>
      </header>

      <PageBody className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0">
          <div className="grid gap-4 lg:sticky lg:top-[4.5rem]">
            <RecordingPanel
              callId={call.id}
              durationMs={call.duration_ms}
              initialMs={audioAvailable ? seekParamMs(sp.t) : null}
              moments={moments}
              available={audioAvailable}
              unavailableReason={unavailableReason}
            />
          </div>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          {reviewing && evaluation && definition ? (
            <>
              <ReviewForm
                orgSlug={org.slug}
                callId={call.id}
                target={{ kind: "review", baseEvaluationId: evaluation.id }}
                baseLabel={evaluation.kind === "ai" ? "the AI" : "a reviewer"}
                definition={definition}
                passThreshold={audit.scorecard!.passThreshold}
                base={audit.criteria.map((c) => ({
                  key: c.key,
                  verdict: c.verdict,
                  score: c.score,
                  reasoning: c.reasoning,
                  evidence: null,
                  start_ms: c.startMs,
                  end_ms: null,
                }))}
                summary={evaluation.summary}
                disputes={audit.openDisputes}
              />
              <CompliancePanel
                findings={audit.findings}
                compliance={compliance}
                playable={audioAvailable}
                canReview={canReview}
              />
            </>
          ) : scored && evaluation ? (
            <>
              <ResultSummary
                audit={audit}
                compliance={compliance}
                criticalCount={critical.length}
                fmtDate={fmtDate}
              />
              {critical.length > 0 && (
                <CriticalFailuresPanel
                  failures={critical}
                  playable={audioAvailable}
                />
              )}
              <ReviewPanel
                audit={audit}
                canReview={canReview && definition !== null}
                reviewHref={`${callHref}?review=1`}
                fmtDate={fmtDate}
              />
              {categories.length > 0 && (
                <CategoryScoresPanel categories={categories} />
              )}
              <CompliancePanel
                findings={audit.findings}
                compliance={compliance}
                playable={audioAvailable}
                canReview={canReview}
              />
              {audit.criteria.length > 0 && (
                <Panel
                  id="criteria"
                  title="Scorecard results"
                  description="Each criterion's verdict, points and the reason given."
                  actions={
                    canReview &&
                    evaluation.kind === "ai" && (
                      <GradeCallButton callId={call.id} again />
                    )
                  }
                >
                  <CriteriaList
                    criteria={audit.criteria}
                    playable={audioAvailable}
                  />
                </Panel>
              )}
              <ObservationsPanel
                summary={evaluation.summary}
                facts={facts}
                strengths={strengthsOf(audit.criteria)}
                improvements={improvementsOf(audit.criteria)}
              />
              {evaluation.coaching_tips.length > 0 && (
                <CoachingPanel tips={evaluation.coaching_tips} />
              )}
            </>
          ) : (
            <>
              {status !== "not_sampled" && <CallSteps steps={steps} />}
              <StatusNotice
                status={status}
                awaitingGrade={awaitingGrade}
                call={call}
                canUpload={canUpload}
                canReview={canReview}
                fmtDate={fmtDate}
              />
            </>
          )}
          {!reviewing && (
            <>
              <DetailsPanel rows={details} />
              <HistoryPanel
                entries={audit.history}
                fmtDate={fmtDate}
                partial={!(role === "owner" || role === "admin")}
              />
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}

function HeaderFact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What is holding up a call that has no score yet, and the action that moves it on. */
function StatusNotice({
  status,
  awaitingGrade,
  call,
  canUpload,
  canReview,
  fmtDate,
}: {
  status: CallStatus;
  awaitingGrade: boolean;
  call: CallAudit["call"];
  canUpload: boolean;
  canReview: boolean;
  fmtDate: (iso: string) => string;
}) {
  if (status === "failed")
    return (
      <div className="bg-alert-soft text-alert grid gap-3 rounded-lg p-4 text-sm">
        <p className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {call.failure_reason ?? "This call couldn't be processed."}
          </span>
        </p>
        {canUpload &&
          !call.audio_deleted_at &&
          (call.storage_path || call.source !== "upload") && (
            <div>
              <RetryCallButton callId={call.id} />
            </div>
          )}
      </div>
    );
  if (status === "not_sampled") {
    const expired =
      Boolean(call.audio_deleted_at) ||
      (call.audio_expires_at
        ? Date.parse(call.audio_expires_at) < Date.now()
        : false);
    return (
      <div className="bg-card grid gap-3 rounded-lg border border-dashed p-5 text-sm">
        <p className="flex items-start gap-2">
          <CircleDashed className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-medium">Not audited.</span>{" "}
            <span className="text-muted-foreground">
              {call.audit_reason
                ? `${AUDIT_REASON[call.audit_reason] ?? call.audit_reason}. `
                : ""}
              {expired
                ? "Its audio was kept for 7 days and has been removed."
                : call.audio_expires_at
                  ? `Its audio is kept until ${fmtDate(call.audio_expires_at)}, so you can still audit it.`
                  : "You can still audit it."}
            </span>
          </span>
        </p>
        {canUpload && !expired && (
          <div>
            <AuditCallButton callId={call.id} />
          </div>
        )}
      </div>
    );
  }
  if (status === "transcribed" && !awaitingGrade)
    return (
      <div className="bg-review-soft text-review grid gap-3 rounded-lg p-4 text-sm">
        <p className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {call.grading_error ??
              (call.source === "upload"
                ? "This call is prepared. Audit it to get its score."
                : "This call hasn't been scored yet.")}
          </span>
        </p>
        {canReview && (
          <div>
            <GradeCallButton callId={call.id} />
          </div>
        )}
      </div>
    );
  return null;
}

type Step = {
  title: string;
  body: string;
  state: "done" | "active" | "waiting" | "failed";
};

/** The three steps every call goes through. */
function CallSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="bg-card grid gap-0 rounded-lg border p-2 sm:grid-cols-3">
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
