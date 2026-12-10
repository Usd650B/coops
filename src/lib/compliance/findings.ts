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

/**
 * Whether the findings fail the call: a failed rule that is set to fail the call, unless a
 * reviewer disputed or dismissed that finding.
 */
export function failsCall(
  findings: Pick<FindingDraft, "status" | "fails_call" | "review_status">[],
): boolean {
  return findings.some(
    (f) =>
      f.status === "fail" &&
      f.fails_call &&
      f.review_status !== "disputed" &&
      f.review_status !== "dismissed",
  );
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
