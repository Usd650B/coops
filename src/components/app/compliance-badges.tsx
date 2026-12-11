import { Badge } from "@/components/ui/badge";
import { SEVERITY_LABELS, STATUS_LABELS } from "@/lib/compliance/findings";
import type {
  ComplianceSeverity,
  ComplianceStatus,
  FindingReview,
} from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

const SEVERITY_TONE: Record<ComplianceSeverity, string> = {
  critical: "bg-alert-soft text-alert",
  high: "bg-alert-soft text-alert",
  medium: "bg-review-soft text-review",
  low: "bg-muted text-muted-foreground",
};

export function SeverityBadge({ severity }: { severity: ComplianceSeverity }) {
  return (
    <Badge variant="secondary" className={cn(SEVERITY_TONE[severity])}>
      {SEVERITY_LABELS[severity]}
    </Badge>
  );
}

const STATUS_TONE: Record<ComplianceStatus, string> = {
  pass: "bg-pass-soft text-pass",
  fail: "bg-alert-soft text-alert",
  unclear: "bg-review-soft text-review",
  not_applicable: "bg-muted text-muted-foreground",
};

/** The AI's result for a rule on one call. */
export function FindingStatusBadge({ status }: { status: ComplianceStatus }) {
  return (
    <Badge variant="secondary" className={cn(STATUS_TONE[status])}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

export const REVIEW_LABELS: Record<FindingReview, string> = {
  open: "Needs review",
  confirmed: "Confirmed",
  disputed: "Disputed",
  dismissed: "Dismissed",
};

export function ReviewBadge({ review }: { review: FindingReview }) {
  return (
    <Badge
      variant={review === "open" ? "secondary" : "outline"}
      className={cn(review === "open" && "bg-review-soft text-review")}
    >
      {REVIEW_LABELS[review]}
    </Badge>
  );
}

/** A call's compliance in one word: any breach, else a result waiting for review, else passed. */
export type CallCompliance = "breach" | "review" | "passed" | "unchecked";

export const CALL_COMPLIANCE_LABELS: Record<CallCompliance, string> = {
  breach: "Breach",
  review: "Needs review",
  passed: "Passed",
  unchecked: "Not checked",
};

const CALL_COMPLIANCE_TONE: Record<CallCompliance, string> = {
  breach: "bg-alert-soft text-alert",
  review: "bg-review-soft text-review",
  passed: "bg-pass-soft text-pass",
  unchecked: "bg-muted text-muted-foreground",
};

export function CallComplianceBadge({
  compliance,
}: {
  compliance: CallCompliance;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn(CALL_COMPLIANCE_TONE[compliance])}
      title={
        compliance === "unchecked"
          ? "No compliance rule applied to this call"
          : undefined
      }
    >
      {CALL_COMPLIANCE_LABELS[compliance]}
    </Badge>
  );
}
