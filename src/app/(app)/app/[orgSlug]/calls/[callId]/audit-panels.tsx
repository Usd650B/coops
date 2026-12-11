import Link from "next/link";
import { CircleAlert, ClipboardPen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AREA_LABELS } from "@/lib/scorecards/definition";
import { STATUS_LABELS } from "@/lib/compliance/findings";
import {
  findingStatus,
  fmt,
  TONE_DOT,
  type AuditCriterion,
  type AuditFinding,
  type CategoryScore,
  type CriticalFailure,
} from "@/lib/calls/audit-view";
import type {
  CallAudit,
  HistoryEntry,
  ReviewState,
} from "@/lib/calls/call-audit";
import type {
  CustomerSentiment,
  Resolution,
} from "@/lib/supabase/database.types";
import {
  CallComplianceBadge,
  FindingStatusBadge,
  ReviewBadge,
  SeverityBadge,
  type CallCompliance,
} from "@/components/app/compliance-badges";
import { FindingReview } from "../../compliance/finding-review";
import { TimeLink } from "./recording";
import { ApproveButton } from "./review-controls";

type DateFormat = (iso: string) => string;

export const SENTIMENT_LABEL: Record<CustomerSentiment, string> = {
  positive: "Positive",
  neutral: "Neutral",
  negative: "Negative",
};

export const RESOLUTION_LABEL: Record<Resolution, string> = {
  resolved: "Resolved",
  partially_resolved: "Partly resolved",
  unresolved: "Not resolved",
  unclear: "Unclear",
};

/** One titled block of the audit. */
export function Panel({
  id,
  title,
  description,
  actions,
  tone,
  children,
}: {
  id?: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: "alert";
  children: React.ReactNode;
}) {
  const headingId = `${id ?? title.toLowerCase().replace(/\W+/g, "-")}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "bg-card grid min-w-0 scroll-mt-20 gap-3 rounded-lg border p-4",
        tone === "alert" && "border-alert/40",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid gap-0.5">
          <h2
            id={headingId}
            className={cn(
              "text-sm font-medium",
              tone === "alert" && "text-alert",
            )}
          >
            {title}
          </h2>
          {description && (
            <p className="text-muted-foreground text-xs">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {children}
    </section>
  );
}

function pct(n: number) {
  return `${fmt(n)}%`;
}

/** The overall result: score, pass or fail, how it was reached and who checked it. */
export function ResultSummary({
  audit,
  compliance,
  criticalCount,
  fmtDate,
}: {
  audit: CallAudit;
  compliance: CallCompliance;
  criticalCount: number;
  fmtDate: DateFormat;
}) {
  const e = audit.evaluation!;
  const score = Number(e.score_pct);
  const earned = e.earned_pct == null ? null : Number(e.earned_pct);
  const review = audit.review;
  return (
    <Panel id="result" title="Overall result">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <p
          className={cn(
            "text-4xl font-semibold tracking-tight tabular-nums",
            e.passed ? "text-pass" : "text-alert",
          )}
        >
          {pct(score)}
        </p>
        <div className="grid gap-1.5 pb-1">
          <div className="flex flex-wrap gap-1.5">
            <Badge
              className={
                e.passed ? "bg-pass-soft text-pass" : "bg-alert-soft text-alert"
              }
            >
              {e.passed ? "Pass" : "Fail"}
            </Badge>
            {criticalCount > 0 && (
              <Badge className="bg-alert-soft text-alert">
                {criticalCount === 1
                  ? "Critical failure"
                  : `${criticalCount} critical failures`}
              </Badge>
            )}
            <CallComplianceBadge compliance={compliance} />
            <ReviewStateBadge review={review} />
          </div>
          <p className="text-muted-foreground text-xs tabular-nums">
            {fmt(Number(e.total_score))} of {fmt(Number(e.max_score))} points
            {audit.scorecard &&
              ` · pass mark ${pct(audit.scorecard.passThreshold)} · ${audit.scorecard.name} v${audit.scorecard.version}`}
          </p>
        </div>
      </div>
      {e.critical_rule === "zero_score" &&
        earned != null &&
        earned !== score && (
          <p className="bg-alert-soft text-alert flex items-start gap-2 rounded-md px-3 py-2 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            The agent earned {pct(earned)}. A critical criterion was missed, so
            the scorecard&apos;s rule set the score to 0.
          </p>
        )}
      {e.critical_rule === "fail_call" && (
        <p className="bg-alert-soft text-alert flex items-start gap-2 rounded-md px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />A critical criterion
          was missed, so the call fails. The score shown is the one earned.
        </p>
      )}
      {e.compliance_failed && (
        <p className="bg-alert-soft text-alert flex items-start gap-2 rounded-md px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />A compliance rule
          that fails the call was broken. The call fails; the score itself is
          unchanged.
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        Scored by AI
        {review && review.state !== "ai"
          ? ` · ${review.state === "approved" ? "approved" : "reviewed"} by ${review.by} on ${fmtDate(review.at)}`
          : ` on ${fmtDate(e.created_at)}`}
      </p>
    </Panel>
  );
}

function ReviewStateBadge({ review }: { review: ReviewState | null }) {
  if (!review) return null;
  if (review.state === "ai")
    return review.needsReview ? (
      <Badge className="bg-review-soft text-review">Needs review</Badge>
    ) : (
      <Badge variant="secondary">Not reviewed</Badge>
    );
  return (
    <Badge variant="outline">
      {review.state === "approved" ? "Approved" : "Reviewed"}
    </Badge>
  );
}

/** Failures that are more than lost points, kept apart from the score's deductions. */
export function CriticalFailuresPanel({
  failures,
  playable,
}: {
  failures: CriticalFailure[];
  playable: boolean;
}) {
  return (
    <Panel
      id="critical"
      title="Critical failures"
      tone="alert"
      description="Each of these fails the call on its own. They're listed apart from the points lost below."
    >
      <ul className="grid gap-2">
        {failures.map((f) => (
          <li key={f.id} className="flex items-start gap-3 text-sm">
            <span
              className="bg-alert mt-1.5 size-2 shrink-0 rounded-full"
              aria-hidden="true"
            />
            <span className="grid flex-1 gap-0.5">
              <span className="font-medium">{f.label}</span>
              <span className="text-muted-foreground text-xs">{f.detail}</span>
            </span>
            {f.startMs != null && (
              <TimeLink
                ms={f.startMs}
                playable={playable}
                className="text-xs"
              />
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Points per scorecard section. */
export function CategoryScoresPanel({
  categories,
}: {
  categories: CategoryScore[];
}) {
  return (
    <Panel
      id="categories"
      title="Category scores"
      description="Points earned in each section of the scorecard. Criteria that didn't apply don't count."
    >
      <ul className="grid gap-3">
        {categories.map((c, i) => (
          <li key={`${i}-${c.title}`} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0">
                {c.title}
                {c.area && AREA_LABELS[c.area] !== c.title && (
                  <span className="text-muted-foreground ml-1.5 text-xs">
                    {AREA_LABELS[c.area]}
                  </span>
                )}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {c.pct == null ? (
                  "Didn't apply"
                ) : (
                  <>
                    {fmt(c.earned)}/{fmt(c.max)} ·{" "}
                    <span className="text-foreground font-medium">
                      {pct(c.pct)}
                    </span>
                  </>
                )}
              </span>
            </div>
            <div
              className="bg-muted h-1.5 overflow-hidden rounded-full"
              role="img"
              aria-label={
                c.pct == null
                  ? `${c.title}: didn't apply`
                  : `${c.title}: ${pct(c.pct)}`
              }
            >
              <div
                className="bg-foreground/70 h-full rounded-full"
                style={{ width: `${c.pct ?? 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Each compliance rule checked on the call, with a reviewer's decision where there is one. */
export function CompliancePanel({
  findings,
  compliance,
  playable,
  canReview,
}: {
  findings: AuditFinding[];
  compliance: CallCompliance;
  playable: boolean;
  canReview: boolean;
}) {
  const open = findings.filter((f) => f.reviewStatus === "open").length;
  return (
    <Panel
      id="compliance"
      title="Compliance"
      description={
        findings.length === 0
          ? undefined
          : open
            ? `${open} ${open === 1 ? "result needs" : "results need"} a reviewer's decision.`
            : "Checked separately from the score: a failed rule never changes the points."
      }
      actions={<CallComplianceBadge compliance={compliance} />}
    >
      {findings.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No compliance rules were checked on this call.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {findings.map((f) => {
            const status = findingStatus(f);
            const changed = f.reviewedStatus && f.reviewedStatus !== f.status;
            return (
              <li key={f.id} className="grid gap-2 px-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="grid gap-1">
                    <p className="text-sm font-medium">{f.ruleTitle}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <FindingStatusBadge status={status} />
                      <SeverityBadge severity={f.severity} />
                      {f.reviewStatus && (
                        <ReviewBadge review={f.reviewStatus} />
                      )}
                      {f.failsCall && (
                        <span className="text-muted-foreground text-xs">
                          Fails the call
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {f.startMs != null && (
                      <TimeLink
                        ms={f.startMs}
                        playable={playable}
                        className="text-xs"
                      />
                    )}
                    {canReview && (
                      <FindingReview
                        findingId={f.id}
                        ruleTitle={f.ruleTitle}
                        aiStatus={f.status}
                        reviewedStatus={f.reviewedStatus}
                        reviewStatus={f.reviewStatus}
                        quiet={f.reviewStatus !== "open"}
                      />
                    )}
                  </div>
                </div>
                <p className="text-muted-foreground text-sm">{f.reasoning}</p>
                {(status === "fail" || status === "unclear") &&
                  f.recommendedAction && (
                    <p className="text-sm">
                      <span className="text-muted-foreground">
                        Recommended action:{" "}
                      </span>
                      {f.recommendedAction}
                    </p>
                  )}
                {(changed || f.reviewNote) && f.reviewedAt && (
                  <p className="text-muted-foreground border-l-2 pl-3 text-xs">
                    {changed && <>AI result: {STATUS_LABELS[f.status]}. </>}
                    {f.reviewedBy ? `${f.reviewedBy}: ` : ""}
                    {f.reviewNote ?? "No note."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** What the AI observed about the call, and what the criteria say the agent did well or not. */
export function ObservationsPanel({
  summary,
  facts,
  strengths,
  improvements,
}: {
  summary: string | null;
  facts: { label: string; value: string }[];
  strengths: AuditCriterion[];
  improvements: AuditCriterion[];
}) {
  return (
    <Panel id="observations" title="AI observations">
      {summary ? (
        <p className="text-sm leading-relaxed whitespace-pre-line">{summary}</p>
      ) : (
        <p className="text-muted-foreground text-sm">
          No summary was recorded.
        </p>
      )}
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 sm:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label} className="grid gap-0.5">
              <dt className="text-muted-foreground text-xs">{f.label}</dt>
              <dd className="text-sm">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(strengths.length > 0 || improvements.length > 0) && (
        <div className="grid gap-4 border-t pt-3 sm:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <h3 className="text-muted-foreground text-xs font-medium">
              Strengths
            </h3>
            {strengths.length ? (
              <ul className="grid gap-1 text-sm">
                {strengths.map((c) => (
                  <li key={c.key} className="flex items-start gap-2">
                    <span
                      className="bg-pass mt-1.5 size-1.5 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    {c.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                No criterion was fully met.
              </p>
            )}
          </div>
          <div className="grid content-start gap-1.5">
            <h3 className="text-muted-foreground text-xs font-medium">
              Areas to improve
            </h3>
            {improvements.length ? (
              <ul className="grid gap-1 text-sm">
                {improvements.map((c) => (
                  <li key={c.key} className="flex items-start gap-2">
                    <span
                      className={cn(
                        "mt-1.5 size-1.5 shrink-0 rounded-full",
                        c.verdict === "not_met" ? "bg-alert" : "bg-review",
                      )}
                      aria-hidden="true"
                    />
                    <span>
                      {c.label}
                      <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">
                        {c.verdict === "partial"
                          ? `${fmt(c.score)}/${fmt(c.max)}`
                          : "not met"}
                        {c.critical && c.verdict === "not_met" && " · critical"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                Every criterion that applied was met.
              </p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

/** The AI's coaching tips for the agent on this call. */
export function CoachingPanel({ tips }: { tips: string[] }) {
  return (
    <Panel
      id="coaching"
      title="Coaching recommendations"
      description="What the agent could do differently, based on this call."
    >
      <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
        {tips.map((t, i) => (
          <li key={i} className="pl-1">
            {t}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Who checked the evaluation, and the reviewer's actions. */
export function ReviewPanel({
  audit,
  canReview,
  reviewHref,
  fmtDate,
}: {
  audit: CallAudit;
  canReview: boolean;
  reviewHref: string;
  fmtDate: DateFormat;
}) {
  const e = audit.evaluation!;
  const review = audit.review!;
  const openFindings = audit.findings.filter(
    (f) => f.reviewStatus === "open",
  ).length;
  const disputes = audit.openDisputes.length;
  return (
    <Panel
      id="review"
      title="Human review"
      actions={
        canReview && (
          <>
            {review.state === "ai" && disputes === 0 && (
              <ApproveButton
                callId={audit.call.id}
                evaluationId={e.id}
                pct={pct(Number(e.score_pct))}
              />
            )}
            <Button
              size="sm"
              variant={disputes > 0 ? "default" : "outline"}
              asChild
            >
              <Link href={reviewHref}>
                <ClipboardPen />
                {review.state === "ai" ? "Review evaluation" : "Review again"}
              </Link>
            </Button>
          </>
        )
      }
    >
      <p className="text-sm">
        {review.state === "ai" ? (
          <>
            Not reviewed yet.
            {review.needsReview &&
              " The AI was unsure about part of this call, so a person should check it."}
          </>
        ) : review.state === "approved" ? (
          <>
            Approved by <span className="font-medium">{review.by}</span> on{" "}
            {fmtDate(review.at)}, with the AI&apos;s verdicts unchanged.
          </>
        ) : (
          <>
            Reviewed by <span className="font-medium">{review.by}</span> on{" "}
            {fmtDate(review.at)}: {review.changes}{" "}
            {review.changes === 1 ? "criterion" : "criteria"} changed
            {review.previousPct != null &&
              review.previousPct !== Number(e.score_pct) &&
              `, score ${pct(Number(e.score_pct))} (was ${pct(review.previousPct)})`}
            .
          </>
        )}
      </p>
      {(disputes > 0 || openFindings > 0) && (
        <ul className="text-review grid gap-1 text-sm">
          {disputes > 0 && (
            <li>
              The agent disputed{" "}
              {disputes === 1 ? "a result" : `${disputes} results`}. Review the
              score to settle {disputes === 1 ? "it" : "them"}.
            </li>
          )}
          {openFindings > 0 && (
            <li>
              <a
                href="#compliance"
                className="underline-offset-2 hover:underline"
              >
                {openFindings} compliance{" "}
                {openFindings === 1 ? "result needs" : "results need"} a
                decision
              </a>
              .
            </li>
          )}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        The AI&apos;s original result and every change are kept, with who made
        it and when (see History).
      </p>
    </Panel>
  );
}

/** Every score, review, decision and dispute on the call, oldest first. */
export function HistoryPanel({
  entries,
  fmtDate,
  partial,
}: {
  entries: HistoryEntry[];
  fmtDate: DateFormat;
  /** True when the viewer can't read the organization's audit log. */
  partial: boolean;
}) {
  return (
    <Panel
      id="history"
      title="History"
      description={
        partial
          ? "Scores, reviews, decisions and disputes. Owners and admins also see who played or downloaded the recording."
          : "Everything recorded about this call, oldest first."
      }
    >
      <ol className="grid gap-3">
        {entries.map((h, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full",
                h.tone ? TONE_DOT[h.tone] : "bg-muted-foreground/30",
              )}
              aria-hidden="true"
            />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <p>
                {h.who && <span className="font-medium">{h.who} · </span>}
                {h.title}
              </p>
              {h.detail && (
                <p className="text-muted-foreground text-xs break-words whitespace-pre-line">
                  {h.detail}
                </p>
              )}
            </div>
            <time
              dateTime={h.at}
              className="text-muted-foreground shrink-0 text-xs tabular-nums"
            >
              {fmtDate(h.at)}
            </time>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Facts about the call itself. */
export function DetailsPanel({
  rows,
}: {
  rows: { label: string; value: React.ReactNode }[];
}) {
  return (
    <Panel id="details" title="Call details">
      <dl className="grid gap-2.5 text-sm">
        {rows.map((r) => (
          <div
            key={r.label}
            className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3"
          >
            <dt className="text-muted-foreground text-xs">{r.label}</dt>
            <dd className="min-w-0 break-words">{r.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
