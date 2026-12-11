import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/calls/files";
import { orgTimeZone } from "@/lib/analytics/period";
import type { CallAudit } from "@/lib/calls/call-audit";
import {
  areaPct,
  callComplianceOf,
  categoryScores,
  criticalFailuresOf,
  findingStatus,
  fmt,
  improvementsOf,
  strengthsOf,
  VERDICT_LABELS,
  type AuditCriterion,
} from "@/lib/calls/audit-view";
import { STATUS_LABELS } from "@/lib/compliance/findings";
import type {
  CriterionVerdict,
  OrganizationRow,
  OrgRole,
} from "@/lib/supabase/database.types";
import {
  CallComplianceBadge,
  FindingStatusBadge,
  REVIEW_LABELS,
  SeverityBadge,
} from "@/components/app/compliance-badges";
import { languageName, SOURCE_LABEL } from "@/components/app/call-status";
import { RESOLUTION_LABEL, SENTIMENT_LABEL } from "../audit-panels";

const VERDICT_TEXT: Record<CriterionVerdict, string> = {
  met: "text-pass",
  partial: "text-review",
  not_met: "text-alert",
  not_applicable: "text-muted-foreground",
};

const TH =
  "text-muted-foreground py-2 pr-4 text-left text-xs font-medium last:pr-0";
const TD = "py-2.5 pr-4 align-top last:pr-0";

/**
 * A call's audit as one printable page: the result, critical failures, category scores,
 * compliance, every criterion with its reason and time in the recording, the AI's
 * observations, coaching and the call's history. Printing it, or saving it as a PDF, is
 * recorded in the call's history.
 */
export function CallReportDocument({
  audit,
  org,
  role,
  preparedBy,
}: {
  audit: CallAudit;
  org: Pick<OrganizationRow, "name" | "country">;
  role: OrgRole;
  /** The name of the person printing it. */
  preparedBy: string | null;
}) {
  const { call, evaluation } = audit;
  if (!evaluation) return null;
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: orgTimeZone(org.country),
  });
  const fmtDate = (iso: string) => dateFmt.format(new Date(iso));

  const score = Number(evaluation.score_pct);
  const earned =
    evaluation.earned_pct == null ? null : Number(evaluation.earned_pct);
  const compliance = callComplianceOf(audit.findings);
  const critical = criticalFailuresOf(audit.criteria, audit.findings);
  const categories = categoryScores(audit.criteria);
  const communication = areaPct(audit.criteria, "communication");
  const strengths = strengthsOf(audit.criteria);
  const improvements = improvementsOf(audit.criteria);
  const sections = groupBySection(audit.criteria);
  const review = audit.review;

  const reviewLine =
    !review || review.state === "ai"
      ? review?.needsReview
        ? "Not reviewed by a person yet. The AI was unsure about part of this call."
        : "Not reviewed by a person yet."
      : review.state === "approved"
        ? `Approved by ${review.by} on ${fmtDate(review.at)}, with the AI's verdicts unchanged.`
        : `Reviewed by ${review.by} on ${fmtDate(review.at)}: ${review.changes} ${review.changes === 1 ? "criterion" : "criteria"} changed${review.previousPct != null && review.previousPct !== score ? ` (was ${fmt(review.previousPct)}%)` : ""}.`;

  const facts: [string, string][] = [
    ["Agent", audit.agent?.name ?? "Unassigned"],
    ["Team", audit.team?.name ?? "—"],
    ["Department", audit.department ?? "—"],
    ["Call date", fmtDate(call.occurred_at ?? call.created_at)],
    ["Duration", formatDuration(call.duration_ms)],
    [
      "Language",
      call.languages?.length
        ? call.languages.map((l) => languageName(l)).join(", ")
        : "—",
    ],
    [
      "Direction",
      call.direction
        ? call.direction === "inbound"
          ? "Inbound"
          : "Outbound"
        : "—",
    ],
    ["Source", SOURCE_LABEL[call.source] ?? call.source],
    [
      "Scorecard",
      audit.scorecard
        ? `${audit.scorecard.name} v${audit.scorecard.version}`
        : "—",
    ],
    [
      "Pass mark",
      audit.scorecard ? `${fmt(audit.scorecard.passThreshold)}%` : "—",
    ],
    ["Call reference", call.external_ref ?? "—"],
    ["Reason for calling", call.contact_reason ?? "—"],
  ];

  const observed: [string, string][] = [
    ...(call.customer_sentiment
      ? [
          ["Customer sentiment", SENTIMENT_LABEL[call.customer_sentiment]] as [
            string,
            string,
          ],
        ]
      : []),
    ...(evaluation.resolution
      ? [
          ["Problem resolution", RESOLUTION_LABEL[evaluation.resolution]] as [
            string,
            string,
          ],
        ]
      : []),
    ...(communication != null
      ? [["Communication", `${fmt(communication)}%`] as [string, string]]
      : []),
  ];

  return (
    <article className="bg-card mx-auto grid w-full max-w-4xl gap-8 rounded-lg border p-6 sm:p-10 print:max-w-none print:gap-6 print:rounded-none print:border-0 print:p-0">
      <header className="grid gap-1">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {org.name} · Call audit report
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Call {call.id.slice(0, 8).toUpperCase()}
        </h1>
        <p className="text-muted-foreground text-sm break-all">
          {call.original_filename}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="grid min-w-0 gap-0.5">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>

      <section
        aria-labelledby="result-heading"
        className="grid gap-4 rounded-lg border p-5 break-inside-avoid"
      >
        <h2 id="result-heading" className="sr-only">
          Result
        </h2>
        <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
          <div className="grid gap-0.5">
            <p className="text-muted-foreground text-xs">QA score</p>
            <p
              className={cn(
                "text-4xl font-semibold tracking-tight tabular-nums",
                evaluation.passed ? "text-pass" : "text-alert",
              )}
            >
              {fmt(score)}%
            </p>
            <p className="text-sm font-medium">
              {evaluation.passed ? "Pass" : "Fail"}
            </p>
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground text-xs">Points</dt>
              <dd className="tabular-nums">
                {fmt(Number(evaluation.total_score))} of{" "}
                {fmt(Number(evaluation.max_score))}
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground text-xs">Compliance</dt>
              <dd>
                <CallComplianceBadge compliance={compliance} />
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground text-xs">
                Critical failures
              </dt>
              <dd className={cn(critical.length && "text-alert font-medium")}>
                {critical.length || "None"}
              </dd>
            </div>
            <div className="grid gap-0.5 sm:col-span-2">
              <dt className="text-muted-foreground text-xs">Human review</dt>
              <dd>{reviewLine}</dd>
            </div>
          </dl>
        </div>
        {evaluation.critical_rule === "zero_score" &&
          earned != null &&
          earned !== score && (
            <Notice>
              The agent earned {fmt(earned)}%. A critical criterion was missed,
              so the scorecard&apos;s rule set the score to 0.
            </Notice>
          )}
        {evaluation.critical_rule === "fail_call" && (
          <Notice>
            A critical criterion was missed, so the call fails. The score shown
            is the one earned.
          </Notice>
        )}
        {evaluation.compliance_failed && (
          <Notice>
            A compliance rule that fails the call was broken. The call fails;
            the score itself is unchanged.
          </Notice>
        )}
      </section>

      {critical.length > 0 && (
        <Section title="Critical failures">
          <p className="text-muted-foreground -mt-1 text-xs">
            Each of these fails the call on its own, apart from the points lost.
          </p>
          <ul className="grid gap-2 text-sm">
            {critical.map((f) => (
              <li
                key={f.id}
                className="flex items-start gap-3 break-inside-avoid"
              >
                <span
                  className="bg-alert mt-1.5 size-2 shrink-0 rounded-full print:[print-color-adjust:exact]"
                  aria-hidden="true"
                />
                <span className="grid flex-1 gap-0.5">
                  <span className="font-medium">{f.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {f.detail}
                  </span>
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {f.startMs != null ? formatDuration(f.startMs) : ""}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {categories.length > 0 && (
        <Section title="Category scores">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className={TH}>
                  Section
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Points
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Score
                </th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c, i) => (
                <tr
                  key={`${i}-${c.title}`}
                  className="border-b break-inside-avoid last:border-0"
                >
                  <td className={TD}>{c.title}</td>
                  <td className={cn(TD, "text-right tabular-nums")}>
                    {c.pct == null ? "—" : `${fmt(c.earned)} / ${fmt(c.max)}`}
                  </td>
                  <td className={cn(TD, "text-right font-medium tabular-nums")}>
                    {c.pct == null ? "Didn't apply" : `${fmt(c.pct)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title="Compliance">
        {audit.findings.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No compliance rules were checked on this call.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className={TH}>
                  Rule
                </th>
                <th scope="col" className={TH}>
                  Result
                </th>
                <th scope="col" className={TH}>
                  Severity
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Time
                </th>
              </tr>
            </thead>
            <tbody>
              {audit.findings.map((f) => {
                const status = findingStatus(f);
                const changed =
                  f.reviewedStatus !== null && f.reviewedStatus !== f.status;
                return (
                  <tr
                    key={f.id}
                    className="border-b break-inside-avoid last:border-0"
                  >
                    <td className={TD}>
                      <div className="grid gap-1">
                        <p className="font-medium">
                          {f.ruleTitle}
                          {f.failsCall && (
                            <span className="text-muted-foreground font-normal">
                              {" "}
                              · fails the call
                            </span>
                          )}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {f.reasoning}
                        </p>
                        {(status === "fail" || status === "unclear") &&
                          f.recommendedAction && (
                            <p className="text-xs">
                              <span className="text-muted-foreground">
                                Recommended action:{" "}
                              </span>
                              {f.recommendedAction}
                            </p>
                          )}
                        {f.reviewStatus === "open" ? (
                          <p className="text-review text-xs">
                            Waiting for a reviewer&apos;s decision.
                          </p>
                        ) : (
                          f.reviewStatus && (
                            <p className="text-muted-foreground text-xs">
                              {REVIEW_LABELS[f.reviewStatus]}
                              {f.reviewedBy && ` by ${f.reviewedBy}`}
                              {f.reviewedAt && ` on ${fmtDate(f.reviewedAt)}`}.
                              {changed &&
                                ` AI result: ${STATUS_LABELS[f.status]}.`}
                              {f.reviewNote && ` Note: ${f.reviewNote}`}
                            </p>
                          )
                        )}
                      </div>
                    </td>
                    <td className={TD}>
                      <FindingStatusBadge status={status} />
                    </td>
                    <td className={TD}>
                      <SeverityBadge severity={f.severity} />
                    </td>
                    <td className={cn(TD, "text-right tabular-nums")}>
                      {f.startMs != null ? formatDuration(f.startMs) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>

      {sections.length > 0 && (
        <Section title="Scorecard results">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className={TH}>
                  Criterion
                </th>
                <th scope="col" className={TH}>
                  Result
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Points
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  Time
                </th>
              </tr>
            </thead>
            {sections.map((s, i) => (
              <tbody key={`${i}-${s.title}`}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={4}
                    className="text-muted-foreground pt-4 pb-1 text-left text-xs font-semibold tracking-wide uppercase"
                  >
                    {s.title}
                  </th>
                </tr>
                {s.rows.map((r) => (
                  <tr
                    key={r.key}
                    className="border-b break-inside-avoid last:border-0"
                  >
                    <td className={TD}>
                      <div className="grid gap-1">
                        <p>
                          {r.label}
                          {r.critical && (
                            <span className="text-alert text-xs">
                              {" "}
                              · critical
                            </span>
                          )}
                        </p>
                        {r.requirement && (
                          <p className="text-xs">
                            <span className="text-muted-foreground">
                              Required by{" "}
                              {r.source === "Scorecard" || !r.source
                                ? "your scorecard"
                                : r.source}
                              :{" "}
                            </span>
                            {r.requirement}
                          </p>
                        )}
                        {r.reasoning && (
                          <p className="text-muted-foreground text-xs">
                            {r.reasoning}
                          </p>
                        )}
                        {r.aiVerdict && r.aiVerdict !== r.verdict && (
                          <p className="text-muted-foreground text-xs">
                            Changed by a reviewer. The AI said{" "}
                            {VERDICT_LABELS[r.aiVerdict].toLowerCase()}.
                          </p>
                        )}
                      </div>
                    </td>
                    <td
                      className={cn(
                        TD,
                        "whitespace-nowrap",
                        VERDICT_TEXT[r.verdict],
                      )}
                    >
                      {VERDICT_LABELS[r.verdict]}
                    </td>
                    <td
                      className={cn(
                        TD,
                        "text-right whitespace-nowrap tabular-nums",
                      )}
                    >
                      {r.verdict === "not_applicable"
                        ? "n/a"
                        : `${fmt(r.score)} / ${fmt(r.max)}`}
                    </td>
                    <td className={cn(TD, "text-right tabular-nums")}>
                      {r.startMs != null ? formatDuration(r.startMs) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </Section>
      )}

      <Section title="AI observations">
        {evaluation.summary ? (
          <p className="text-sm leading-relaxed whitespace-pre-line">
            {evaluation.summary}
          </p>
        ) : (
          <p className="text-muted-foreground text-sm">
            No summary was recorded.
          </p>
        )}
        {observed.length > 0 && (
          <dl className="grid grid-cols-3 gap-x-6 gap-y-3 text-sm">
            {observed.map(([label, value]) => (
              <div key={label} className="grid gap-0.5">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="grid gap-6 sm:grid-cols-2">
          <ListBlock
            title="Strengths"
            empty="No criterion was fully met."
            items={strengths.map((c) => c.label)}
          />
          <ListBlock
            title="Areas to improve"
            empty="Every criterion that applied was met."
            items={improvements.map(
              (c) =>
                `${c.label} (${c.verdict === "partial" ? `${fmt(c.score)} of ${fmt(c.max)}` : "not met"}${c.critical && c.verdict === "not_met" ? ", critical" : ""})`,
            )}
          />
        </div>
      </Section>

      {evaluation.coaching_tips.length > 0 && (
        <Section title="Coaching recommendations">
          <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
            {evaluation.coaching_tips.map((t, i) => (
              <li key={i} className="pl-1 break-inside-avoid">
                {t}
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="History">
        {!(role === "owner" || role === "admin") && (
          <p className="text-muted-foreground -mt-1 text-xs">
            Scores, reviews, decisions and disputes.
          </p>
        )}
        <table className="w-full text-sm">
          <tbody>
            {audit.history.map((h, i) => (
              <tr key={i} className="border-b break-inside-avoid last:border-0">
                <td
                  className={cn(
                    TD,
                    "text-muted-foreground w-44 text-xs whitespace-nowrap tabular-nums",
                  )}
                >
                  {fmtDate(h.at)}
                </td>
                <td className={TD}>
                  <p>
                    {h.who && <span className="font-medium">{h.who} · </span>}
                    {h.title}
                  </p>
                  {h.detail && (
                    <p className="text-muted-foreground text-xs break-words whitespace-pre-line">
                      {h.detail}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <footer className="text-muted-foreground border-t pt-4 text-xs">
        Prepared {preparedBy ? `by ${preparedBy} ` : ""}on{" "}
        {fmtDate(new Date().toISOString())} from Coops. Times are positions in
        the call recording. The AI&apos;s original result and every change made
        by a person are kept with the call.
      </footer>
    </article>
  );
}

function groupBySection(criteria: AuditCriterion[]) {
  const out: { title: string; rows: AuditCriterion[] }[] = [];
  let last = -1;
  for (const c of criteria) {
    if (c.sectionIndex !== last) {
      out.push({ title: c.section, rows: [] });
      last = c.sectionIndex;
    }
    out.at(-1)!.rows.push(c);
  }
  return out;
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <h2 className="border-b pb-1.5 text-sm font-semibold break-after-avoid">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-alert flex items-start gap-2 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function ListBlock({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <div className="grid content-start gap-1.5 break-inside-avoid">
      <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
      {items.length ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm">
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">{empty}</p>
      )}
    </div>
  );
}
