/**
 * How one call's audit is read: category scores, critical failures, moments in the recording,
 * strengths and areas to improve. Pure and client-safe. Everything here is worked out from the
 * stored results (criterion verdicts and compliance findings), never from new AI output.
 */

import { effectiveStatus, STATUS_LABELS } from "@/lib/compliance/findings";
import type { PerformanceArea } from "@/lib/scorecards/definition";
import type { CallCompliance } from "@/components/app/compliance-badges";
import type {
  ComplianceCategory,
  ComplianceSeverity,
  ComplianceStatus,
  CriterionVerdict,
  FindingReview,
} from "@/lib/supabase/database.types";

/** One scorecard criterion's result on the score that counts, in scorecard order. */
export type AuditCriterion = {
  key: string;
  label: string;
  /** Position of the criterion's section in the scorecard. */
  sectionIndex: number;
  section: string;
  area: PerformanceArea | null;
  critical: boolean;
  verdict: CriterionVerdict;
  score: number;
  max: number;
  reasoning: string | null;
  requirement: string | null;
  /** "Scorecard" or the title of the reference document the requirement came from. */
  source: string | null;
  /** Where in the recording the result was found. */
  startMs: number | null;
  needsReview: boolean;
  /** On a reviewed score: the AI's verdict. */
  aiVerdict: CriterionVerdict | null;
};

/** One compliance rule's result on the call. */
export type AuditFinding = {
  id: string;
  ruleTitle: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  failsCall: boolean;
  recommendedAction: string;
  /** The AI's result, which never changes. */
  status: ComplianceStatus;
  /** A reviewer's verdict, when it differs from or settles the AI's result. */
  reviewedStatus: ComplianceStatus | null;
  reviewStatus: FindingReview | null;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reasoning: string;
  startMs: number | null;
  confidence: number | null;
};

export const VERDICT_LABELS: Record<CriterionVerdict, string> = {
  met: "Met",
  partial: "Partly met",
  not_met: "Not met",
  not_applicable: "Not applicable",
};

export type Tone = "fail" | "review" | "pass" | "muted";

/** The dot colour for each tone. */
export const TONE_DOT: Record<Tone, string> = {
  fail: "bg-alert",
  review: "bg-review",
  pass: "bg-pass",
  muted: "bg-muted-foreground/40",
};

/** Points or a percentage: whole numbers as they are, others to one decimal place. */
export function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const VERDICT_TONE: Record<CriterionVerdict, Tone> = {
  met: "pass",
  partial: "review",
  not_met: "fail",
  not_applicable: "muted",
};

const STATUS_TONE: Record<ComplianceStatus, Tone> = {
  pass: "pass",
  fail: "fail",
  unclear: "review",
  not_applicable: "muted",
};

const TONE_ORDER: Record<Tone, number> = {
  fail: 0,
  review: 1,
  pass: 2,
  muted: 3,
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** The result that counts for a finding: the reviewer's verdict, else the AI's. */
export function findingStatus(f: AuditFinding): ComplianceStatus {
  return effectiveStatus({
    status: f.status,
    reviewed_status: f.reviewedStatus,
  });
}

export type CategoryScore = {
  title: string;
  area: PerformanceArea | null;
  earned: number;
  max: number;
  /** Null when every criterion in the section was not applicable. */
  pct: number | null;
  /** Criteria not met. */
  missed: number;
  /** Criteria that counted (not "not applicable"). */
  counted: number;
};

/**
 * Points per scorecard section. Not-applicable criteria count neither way, as in the call's
 * score.
 */
export function categoryScores(criteria: AuditCriterion[]): CategoryScore[] {
  const sections = new Map<number, CategoryScore>();
  for (const c of criteria) {
    let s = sections.get(c.sectionIndex);
    if (!s) {
      s = {
        title: c.section,
        area: c.area,
        earned: 0,
        max: 0,
        pct: null,
        missed: 0,
        counted: 0,
      };
      sections.set(c.sectionIndex, s);
    }
    if (c.verdict === "not_applicable") continue;
    s.earned += c.score;
    s.max += c.max;
    s.counted += 1;
    if (c.verdict === "not_met") s.missed += 1;
  }
  return [...sections.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, s]) => ({
      ...s,
      earned: round1(s.earned),
      max: round1(s.max),
      pct: s.max > 0 ? round1((s.earned / s.max) * 100) : null,
    }));
}

/** The share of points earned in one performance area, or null when none of it counted. */
export function areaPct(
  criteria: AuditCriterion[],
  area: PerformanceArea,
): number | null {
  let earned = 0;
  let max = 0;
  for (const c of criteria)
    if (c.area === area && c.verdict !== "not_applicable") {
      earned += c.score;
      max += c.max;
    }
  return max > 0 ? round1((earned / max) * 100) : null;
}

/** Criteria fully met, the ones worth the most points first. */
export function strengthsOf(
  criteria: AuditCriterion[],
  limit = 4,
): AuditCriterion[] {
  return criteria
    .filter((c) => c.verdict === "met")
    .sort(
      (a, b) =>
        Number(b.critical) - Number(a.critical) ||
        b.max - a.max ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

/** Criteria not met or partly met: critical ones first, then the most points lost. */
export function improvementsOf(
  criteria: AuditCriterion[],
  limit = 6,
): AuditCriterion[] {
  return criteria
    .filter((c) => c.verdict === "not_met" || c.verdict === "partial")
    .sort(
      (a, b) =>
        Number(b.critical && b.verdict === "not_met") -
          Number(a.critical && a.verdict === "not_met") ||
        b.max - b.score - (a.max - a.score) ||
        a.label.localeCompare(b.label),
    )
    .slice(0, limit);
}

export type Moment = {
  id: string;
  kind: "criterion" | "compliance";
  ms: number;
  label: string;
  detail: string;
  tone: Tone;
};

/**
 * Every result tied to a time in the recording, in call order (failures first at the same
 * second). This is how a reviewer gets from a result to the part of the call behind it.
 */
export function momentsOf(
  criteria: AuditCriterion[],
  findings: AuditFinding[],
): Moment[] {
  const out: Moment[] = [];
  for (const c of criteria)
    if (c.startMs != null && c.startMs >= 0)
      out.push({
        id: `criterion:${c.key}`,
        kind: "criterion",
        ms: c.startMs,
        label: c.label,
        detail: VERDICT_LABELS[c.verdict],
        tone: VERDICT_TONE[c.verdict],
      });
  for (const f of findings)
    if (f.startMs != null && f.startMs >= 0) {
      const status = findingStatus(f);
      out.push({
        id: `finding:${f.id}`,
        kind: "compliance",
        ms: f.startMs,
        label: f.ruleTitle,
        detail: STATUS_LABELS[status],
        tone: STATUS_TONE[status],
      });
    }
  return out.sort(
    (a, b) =>
      a.ms - b.ms ||
      TONE_ORDER[a.tone] - TONE_ORDER[b.tone] ||
      a.label.localeCompare(b.label),
  );
}

/** The moment playing at `ms`: the last one at or before it, or null before the first. */
export function activeMoment(moments: Moment[], ms: number): Moment | null {
  let found: Moment | null = null;
  for (const m of moments) {
    if (m.ms > ms) break;
    found = m;
  }
  return found;
}

/**
 * The call's compliance in one word, as the calls list works it out: a breach when a rule
 * failed (after any review), else waiting for review, else passed when a rule was checked.
 */
export function callComplianceOf(findings: AuditFinding[]): CallCompliance {
  if (findings.some((f) => findingStatus(f) === "fail")) return "breach";
  if (findings.some((f) => f.reviewStatus === "open")) return "review";
  if (findings.some((f) => findingStatus(f) === "pass")) return "passed";
  return "unchecked";
}

export type CriticalFailure = {
  id: string;
  kind: "criterion" | "compliance";
  label: string;
  detail: string;
  startMs: number | null;
};

/**
 * Failures that are more than lost points: critical criteria not met, and failed compliance
 * rules that fail the call or are marked critical. Shown apart from the score's deductions.
 */
export function criticalFailuresOf(
  criteria: AuditCriterion[],
  findings: AuditFinding[],
): CriticalFailure[] {
  return [
    ...criteria
      .filter((c) => c.critical && c.verdict === "not_met")
      .map((c) => ({
        id: `criterion:${c.key}`,
        kind: "criterion" as const,
        label: c.label,
        detail: "Critical criterion not met",
        startMs: c.startMs,
      })),
    ...findings
      .filter(
        (f) =>
          findingStatus(f) === "fail" &&
          (f.failsCall || f.severity === "critical"),
      )
      .map((f) => ({
        id: `finding:${f.id}`,
        kind: "compliance" as const,
        label: f.ruleTitle,
        detail: f.failsCall
          ? "Compliance rule that fails the call"
          : "Critical compliance rule failed",
        startMs: f.startMs,
      })),
  ];
}

type Scored = { key: string; verdict: CriterionVerdict; score: number };

/** How many criteria a review changed: a different verdict or different points. */
export function changedCriteria(before: Scored[], after: Scored[]): number {
  const prev = new Map(before.map((b) => [b.key, b]));
  return after.filter((a) => {
    const b = prev.get(a.key);
    return !b || b.verdict !== a.verdict || Math.abs(b.score - a.score) > 1e-6;
  }).length;
}

/** The `?t=` seconds in a link to a call, as milliseconds; null when absent or invalid. */
export function seekParamMs(raw: string | string[] | undefined): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v || !/^\d{1,5}$/.test(v)) return null;
  const seconds = Number(v);
  return seconds <= 6 * 3600 ? seconds * 1000 : null;
}
