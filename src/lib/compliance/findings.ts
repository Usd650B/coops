import type {
  ComplianceCategory,
  ComplianceSeverity,
  ComplianceStatus,
  FindingReview,
} from "@/lib/supabase/database.types";
import type { Segment } from "@/lib/providers/transcription/types";
import type { GradeOutput } from "@/lib/grading/prompt";

/** A compliance rule as stored, the part the grader and the findings need. */
export type RuleForGrading = {
  id: string;
  key: string;
  title: string;
  description: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  recommended_action: string;
  fails_call: boolean;
};

/** One rule's result on one call, ready to insert (without ids). */
export type FindingDraft = {
  rule_id: string;
  rule_key: string;
  rule_title: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  fails_call: boolean;
  recommended_action: string;
  status: ComplianceStatus;
  reasoning: string;
  evidence: string | null;
  start_ms: number | null;
  end_ms: number | null;
  confidence: number | null;
  review_status: FindingReview | null;
};

/** Below this confidence a finding is sent to a person, whatever its status. */
export const FINDING_REVIEW_CONFIDENCE = 0.6;

/**
 * Turns the grader's compliance answers into one finding per active rule. A rule the grader
 * skipped is "unclear" (never a silent pass). Failed, unclear and low-confidence findings are
 * opened for human review.
 */
export function toFindings(
  rules: RuleForGrading[],
  output: Pick<GradeOutput, "compliance">,
  segments: Segment[],
): FindingDraft[] {
  const byKey = new Map(output.compliance.map((c) => [c.key, c]));
  return rules.map((rule) => {
    const answer = byKey.get(rule.key);
    const seg =
      answer?.turn != null && answer.turn >= 0 && answer.turn < segments.length
        ? segments[answer.turn]
        : undefined;
    const confidence =
      answer && Number.isFinite(answer.confidence)
        ? Math.min(1, Math.max(0, answer.confidence))
        : answer
          ? null
          : 0;
    const status: ComplianceStatus = answer?.status ?? "unclear";
    const unsure = confidence != null && confidence < FINDING_REVIEW_CONFIDENCE;
    return {
      rule_id: rule.id,
      rule_key: rule.key,
      rule_title: rule.title,
      category: rule.category,
      severity: rule.severity,
      fails_call: rule.fails_call,
      recommended_action: rule.recommended_action,
      status,
      reasoning: answer
        ? answer.reasoning.replace(/\s+/g, " ").trim().slice(0, 2000)
        : "The grader did not return a result for this rule.",
      evidence: answer?.evidence_quote
        ? answer.evidence_quote.slice(0, 1000)
        : null,
      start_ms: seg?.start_ms ?? null,
      end_ms: seg?.end_ms ?? null,
      confidence,
      review_status:
        status === "fail" || status === "unclear" || unsure ? "open" : null,
    };
  });
}

type Judged = {
  status: ComplianceStatus;
  /** A reviewer's verdict, when it differs from or settles the AI's result. */
  reviewed_status?: ComplianceStatus | null;
};

/** The result that counts: the reviewer's verdict where there is one, else the AI's. */
export function effectiveStatus(f: Judged): ComplianceStatus {
  return f.reviewed_status ?? f.status;
}

/**
 * Whether the findings fail the call: a rule set to fail the call whose result, after any
 * review, is a failure.
 */
export function failsCall(findings: (Judged & { fails_call: boolean })[]): boolean {
  return findings.some((f) => f.fails_call && effectiveStatus(f) === "fail");
}

/** What a reviewer can decide about a rule on one call. */
export type ReviewVerdict = "pass" | "fail" | "not_applicable";

/**
 * How a reviewer's verdict is recorded next to the AI's result, which never changes:
 * agreeing confirms it; settling an unclear result confirms it with the verdict; saying the
 * rule didn't apply dismisses it; reversing a result disputes it.
 */
export function reviewOutcome(
  ai: ComplianceStatus,
  verdict: ReviewVerdict,
): { review_status: FindingReview; reviewed_status: ComplianceStatus | null } {
  if (verdict === ai) return { review_status: "confirmed", reviewed_status: null };
  if (verdict === "not_applicable")
    return { review_status: "dismissed", reviewed_status: "not_applicable" };
  if (ai === "unclear") return { review_status: "confirmed", reviewed_status: verdict };
  return { review_status: "disputed", reviewed_status: verdict };
}

export const SEVERITY_LABELS: Record<ComplianceSeverity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const CATEGORY_LABELS: Record<ComplianceCategory, string> = {
  verification: "Customer verification",
  disclosure: "Mandatory disclosure",
  accuracy: "Correct information",
  privacy: "Privacy and data handling",
  procedure: "Approved procedure",
  prohibited: "Prohibited promise or statement",
  escalation: "Required escalation",
  other: "Other",
};

export const STATUS_LABELS: Record<ComplianceStatus, string> = {
  pass: "Passed",
  fail: "Failed",
  not_applicable: "Not applicable",
  unclear: "Unclear",
};

/**
 * Whether an evaluation passes once compliance is known: the scorecard result (no missed
 * critical criterion and a score at or above the pass mark) and no standing compliance failure.
 */
export function evaluationPassed(e: {
  autoFailed: boolean;
  scorePct: number;
  passThreshold: number;
  complianceFailed: boolean;
}): boolean {
  return !e.autoFailed && e.scorePct >= e.passThreshold && !e.complianceFailed;
}
