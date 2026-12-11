import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { orgPeople } from "@/lib/reviews/people";
import { definitionSchema, type Definition } from "@/lib/scorecards/definition";
import { STATUS_LABELS } from "@/lib/compliance/findings";
import { SOURCE_LABEL } from "@/components/app/call-status";
import {
  changedCriteria,
  findingStatus,
  type AuditCriterion,
  type AuditFinding,
  type Tone,
} from "@/lib/calls/audit-view";
import type {
  CallRow,
  ComplianceSeverity,
  DisputeStatus,
  EvaluationRow,
} from "@/lib/supabase/database.types";

type Client = Awaited<ReturnType<typeof createClient>>;

type EvaluationView = Pick<
  EvaluationRow,
  | "id"
  | "kind"
  | "evaluator_id"
  | "based_on_id"
  | "scorecard_version_id"
  | "total_score"
  | "max_score"
  | "score_pct"
  | "earned_pct"
  | "passed"
  | "auto_failed"
  | "compliance_failed"
  | "critical_rule"
  | "needs_review"
  | "summary"
  | "resolution"
  | "coaching_tips"
  | "created_at"
  | "acknowledged_at"
  | "acknowledged_by"
>;

export type HistoryEntry = {
  at: string;
  /** Who did it; null for the system (the AI, the phone system). */
  who: string | null;
  title: string;
  detail: string | null;
  tone: Tone | null;
};

export type ReviewState =
  | { state: "ai"; needsReview: boolean }
  | {
      state: "approved" | "reviewed";
      by: string;
      at: string;
      /** Criteria whose verdict or points the reviewer changed. */
      changes: number;
      /** The score before the review. */
      previousPct: number | null;
    };

export type OpenDisputeView = {
  id: string;
  criterionKey: string;
  comment: string;
  by: string;
};

export type CallAudit = {
  call: CallRow;
  agent: { id: string; name: string } | null;
  team: { name: string; leader: string | null } | null;
  department: string | null;
  /** The score that counts: the latest review, else the latest AI score. */
  evaluation: EvaluationView | null;
  scorecard: {
    name: string;
    version: number;
    passThreshold: number;
    definition: Definition | null;
  } | null;
  criteria: AuditCriterion[];
  findings: AuditFinding[];
  review: ReviewState | null;
  /** Disputes still open on the score that counts (a review must settle them). */
  openDisputes: OpenDisputeView[];
  history: HistoryEntry[];
};

const SEVERITY_ORDER: Record<ComplianceSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};
const STATUS_ORDER = { fail: 0, unclear: 1, pass: 2, not_applicable: 3 };

const DISPUTE_OUTCOME: Record<Exclude<DisputeStatus, "open">, string> = {
  upheld: "Upheld the dispute",
  rejected: "Didn't uphold the dispute",
  withdrawn: "Withdrew the dispute",
};

/** Call actions from the audit log worth showing in a call's history. */
const LOGGED_ACTIONS: Record<string, string> = {
  "call.agent_changed": "Changed the agent",
  "call.audio_downloaded": "Downloaded the recording",
  "call.retried": "Retried processing",
  "call.audit_requested": "Started the audit",
  "call.grade_requested": "Asked the AI to score it again",
  "call.report_exported": "Printed or saved the report",
};

function pctText(n: number) {
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
}

/**
 * Everything one call's audit page and report show: the call, its agent's team and
 * department, the score that counts with its criteria in scorecard order, compliance
 * findings, the review state and the full history (every score, review, verdict and dispute).
 * Reads go through the user's client, so row-level security decides what is visible; the
 * audit log adds its entries only for owners and admins, who are allowed to read it.
 */
export async function loadCallAudit(
  supabase: Client,
  orgId: string,
  callId: string,
  opts: { readAuditLog: boolean },
): Promise<CallAudit | null> {
  const { data: call } = await supabase
    .from("calls")
    .select("*")
    .eq("id", callId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!call) return null;

  const [{ data: evaluations }, { data: disputes }, people, agentRow] =
    await Promise.all([
      supabase
        .from("evaluations")
        .select(
          "id, kind, evaluator_id, based_on_id, scorecard_version_id, total_score, max_score, score_pct, earned_pct, passed, auto_failed, compliance_failed, critical_rule, needs_review, summary, resolution, coaching_tips, created_at, acknowledged_at, acknowledged_by",
        )
        .eq("call_id", callId)
        .neq("kind", "calibration")
        .order("created_at", { ascending: true }),
      supabase
        .from("disputes")
        .select(
          "id, evaluation_id, criterion_key, raised_by, comment, status, resolution, resolved_by, resolved_at, created_at",
        )
        .eq("call_id", callId)
        .order("created_at", { ascending: true }),
      orgPeople(orgId),
      call.agent_id
        ? supabase
            .from("agents")
            .select("id, display_name, team_id")
            .eq("id", call.agent_id)
            .maybeSingle()
            .then((r) => r.data)
        : Promise.resolve(null),
    ]);

  const names = new Map(people.map((p) => [p.id, p.name]));
  const nameOf = (id: string | null) =>
    id ? (names.get(id) ?? "A former member") : null;

  const evals = (evaluations ?? []) as EvaluationView[];
  const evaluation =
    (call.final_evaluation_id
      ? evals.find((e) => e.id === call.final_evaluation_id)
      : undefined) ??
    evals.at(-1) ??
    null;

  const [teamRow, { data: scoreRows }, versionRow, { data: findingRows }] =
    await Promise.all([
      agentRow?.team_id
        ? supabase
            .from("teams")
            .select("name, leader_name, department_id")
            .eq("id", agentRow.team_id)
            .maybeSingle()
            .then((r) => r.data)
        : Promise.resolve(null),
      evals.length
        ? supabase
            .from("criterion_scores")
            .select(
              "evaluation_id, criterion_key, score, max_score, verdict, reasoning, requirement, source, start_ms, confidence, needs_review, ai_verdict, area",
            )
            .in(
              "evaluation_id",
              evals.map((e) => e.id),
            )
        : Promise.resolve({ data: [] as never[] }),
      evaluation
        ? supabase
            .from("scorecard_versions")
            .select("version, definition, pass_threshold, scorecard_id")
            .eq("id", evaluation.scorecard_version_id)
            .maybeSingle()
            .then((r) => r.data)
        : Promise.resolve(null),
      evaluation
        ? supabase
            .from("compliance_findings")
            .select(
              "id, rule_title, category, severity, fails_call, recommended_action, status, reasoning, start_ms, confidence, review_status, reviewed_status, review_note, reviewed_by, reviewed_at",
            )
            .eq("evaluation_id", evaluation.id)
        : Promise.resolve({ data: [] as never[] }),
    ]);

  const [departmentRow, scorecardRow] = await Promise.all([
    teamRow?.department_id
      ? supabase
          .from("departments")
          .select("name")
          .eq("id", teamRow.department_id)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
    versionRow
      ? supabase
          .from("scorecards")
          .select("name")
          .eq("id", versionRow.scorecard_id)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
  ]);

  const def = definitionSchema.safeParse(versionRow?.definition);
  const definition = def.success ? def.data : null;

  // Scores per evaluation, for the criteria and for counting what each review changed.
  const scoresByEval = new Map<
    string,
    NonNullable<typeof scoreRows>[number][]
  >();
  for (const r of scoreRows ?? []) {
    const list = scoresByEval.get(r.evaluation_id) ?? [];
    list.push(r);
    scoresByEval.set(r.evaluation_id, list);
  }
  const scoredOf = (evaluationId: string) =>
    (scoresByEval.get(evaluationId) ?? []).map((r) => ({
      key: r.criterion_key,
      verdict: r.verdict,
      score: Number(r.score),
    }));

  const finalRows = evaluation ? (scoresByEval.get(evaluation.id) ?? []) : [];
  const rowByKey = new Map(finalRows.map((r) => [r.criterion_key, r]));
  const criteria: AuditCriterion[] = definition
    ? definition.sections.flatMap((section, sectionIndex) =>
        section.criteria.flatMap((c) => {
          const r = rowByKey.get(c.key);
          if (!r) return [];
          return [
            {
              key: c.key,
              label: c.label,
              sectionIndex,
              section: section.title,
              area: section.area ?? null,
              critical: c.critical,
              verdict: r.verdict,
              score: Number(r.score),
              max: Number(r.max_score),
              reasoning: r.reasoning,
              requirement: r.requirement,
              source: r.source,
              startMs: r.start_ms,
              needsReview: r.needs_review,
              aiVerdict: r.ai_verdict,
            },
          ];
        }),
      )
    : finalRows.map((r) => ({
        key: r.criterion_key,
        label: r.criterion_key,
        sectionIndex: 0,
        section: "Results",
        area: null,
        critical: false,
        verdict: r.verdict,
        score: Number(r.score),
        max: Number(r.max_score),
        reasoning: r.reasoning,
        requirement: r.requirement,
        source: r.source,
        startMs: r.start_ms,
        needsReview: r.needs_review,
        aiVerdict: r.ai_verdict,
      }));
  const labelOf = new Map(criteria.map((c) => [c.key, c.label]));

  const findings: AuditFinding[] = (findingRows ?? [])
    .map((f) => ({
      id: f.id,
      ruleTitle: f.rule_title,
      category: f.category,
      severity: f.severity,
      failsCall: f.fails_call,
      recommendedAction: f.recommended_action,
      status: f.status,
      reviewedStatus: f.reviewed_status,
      reviewStatus: f.review_status,
      reviewNote: f.review_note,
      reviewedBy: nameOf(f.reviewed_by),
      reviewedAt: f.reviewed_at,
      reasoning: f.reasoning,
      startMs: f.start_ms,
      confidence: f.confidence == null ? null : Number(f.confidence),
    }))
    .sort(
      (a, b) =>
        STATUS_ORDER[findingStatus(a)] - STATUS_ORDER[findingStatus(b)] ||
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        a.ruleTitle.localeCompare(b.ruleTitle),
    );

  // What each human score changed from the score it revised.
  const byId = new Map(evals.map((e) => [e.id, e]));
  const changesOf = (e: EvaluationView) => {
    const base = e.based_on_id ? byId.get(e.based_on_id) : undefined;
    return {
      base,
      changes: base ? changedCriteria(scoredOf(base.id), scoredOf(e.id)) : 0,
    };
  };

  let review: ReviewState | null = null;
  if (evaluation) {
    if (evaluation.kind === "human") {
      const { base, changes } = changesOf(evaluation);
      review = {
        state: changes === 0 ? "approved" : "reviewed",
        by: nameOf(evaluation.evaluator_id) ?? "A reviewer",
        at: evaluation.created_at,
        changes,
        previousPct: base ? Number(base.score_pct) : null,
      };
    } else review = { state: "ai", needsReview: evaluation.needs_review };
  }

  const openDisputes: OpenDisputeView[] = evaluation
    ? (disputes ?? [])
        .filter((d) => d.status === "open" && d.evaluation_id === evaluation.id)
        .map((d) => ({
          id: d.id,
          criterionKey: d.criterion_key,
          comment: d.comment,
          by: nameOf(d.raised_by) ?? "The agent",
        }))
    : [];

  // ---- History: every score, review, verdict and dispute, oldest first.
  const history: HistoryEntry[] = [
    {
      at: call.created_at,
      who: call.source === "upload" ? nameOf(call.uploaded_by) : null,
      title:
        call.source === "upload"
          ? "Uploaded the recording"
          : `Received from ${SOURCE_LABEL[call.source] ?? call.source}`,
      detail: call.original_filename,
      tone: null,
    },
  ];
  let aiScores = 0;
  for (const e of evals) {
    const pct = Number(e.score_pct);
    const result = `${pctText(pct)}, ${e.passed ? "pass" : "fail"}`;
    if (e.kind === "ai") {
      aiScores += 1;
      history.push({
        at: e.created_at,
        who: null,
        title: aiScores === 1 ? "Scored by AI" : "Scored again by AI",
        detail: result,
        tone: e.passed ? "pass" : "fail",
      });
    } else {
      const { base, changes } = changesOf(e);
      history.push({
        at: e.created_at,
        who: nameOf(e.evaluator_id) ?? "A reviewer",
        title:
          changes === 0
            ? "Approved the evaluation"
            : `Reviewed the score: ${changes} ${changes === 1 ? "criterion" : "criteria"} changed`,
        detail:
          base && Number(base.score_pct) !== pct
            ? `${result} (was ${pctText(Number(base.score_pct))})`
            : result,
        tone: e.passed ? "pass" : "fail",
      });
    }
    if (e.acknowledged_at)
      history.push({
        at: e.acknowledged_at,
        who: nameOf(e.acknowledged_by) ?? "The agent",
        title: "Acknowledged the score",
        detail: null,
        tone: null,
      });
  }
  for (const f of findings)
    if (f.reviewedAt && f.reviewStatus && f.reviewStatus !== "open") {
      const verdict = findingStatus(f);
      history.push({
        at: f.reviewedAt,
        who: f.reviewedBy ?? "A reviewer",
        title: `${
          verdict === "fail"
            ? "Confirmed a breach"
            : verdict === "pass"
              ? "Found no breach"
              : "Marked as not applying"
        }: ${f.ruleTitle}`,
        detail:
          [
            f.reviewedStatus && f.reviewedStatus !== f.status
              ? `The AI said ${STATUS_LABELS[f.status].toLowerCase()}`
              : null,
            f.reviewNote,
          ]
            .filter(Boolean)
            .join(". ") || null,
        tone: verdict === "fail" ? "fail" : verdict === "pass" ? "pass" : null,
      });
    }
  for (const d of disputes ?? []) {
    const label = labelOf.get(d.criterion_key) ?? d.criterion_key;
    history.push({
      at: d.created_at,
      who: nameOf(d.raised_by) ?? "The agent",
      title: `Disputed: ${label}`,
      detail: d.comment,
      tone: "review",
    });
    if (d.status !== "open" && d.resolved_at)
      history.push({
        at: d.resolved_at,
        who:
          d.status === "withdrawn"
            ? (nameOf(d.raised_by) ?? "The agent")
            : (nameOf(d.resolved_by) ?? "A reviewer"),
        title: `${DISPUTE_OUTCOME[d.status]}: ${label}`,
        detail: d.resolution,
        tone: null,
      });
  }

  if (opts.readAuditLog) {
    const fields = "action, actor_id, created_at";
    const [{ data: direct }, { data: bulk }] = await Promise.all([
      supabase
        .from("audit_logs")
        .select(fields)
        .eq("org_id", orgId)
        .eq("entity_type", "call")
        .eq("entity_id", callId)
        .order("created_at", { ascending: true })
        .limit(500),
      supabase
        .from("audit_logs")
        .select(fields)
        .eq("org_id", orgId)
        .eq("entity_type", "call")
        .is("entity_id", null)
        .contains("metadata", { call_ids: [callId] })
        .order("created_at", { ascending: true })
        .limit(100),
    ]);
    const plays = new Map<string, { count: number; last: string }>();
    for (const row of [...(direct ?? []), ...(bulk ?? [])]) {
      if (row.action === "call.audio_played") {
        const key = row.actor_id ?? "";
        const p = plays.get(key) ?? { count: 0, last: row.created_at };
        p.count += 1;
        if (row.created_at > p.last) p.last = row.created_at;
        plays.set(key, p);
        continue;
      }
      const title = LOGGED_ACTIONS[row.action];
      if (title)
        history.push({
          at: row.created_at,
          who: nameOf(row.actor_id),
          title,
          detail: null,
          tone: null,
        });
    }
    for (const [actor, p] of plays)
      history.push({
        at: p.last,
        who: nameOf(actor || null),
        title: "Played the recording",
        detail:
          p.count === 1
            ? null
            : `${p.count} times; the time shown is the latest`,
        tone: null,
      });
  }
  history.sort((a, b) => a.at.localeCompare(b.at));

  return {
    call,
    agent: agentRow ? { id: agentRow.id, name: agentRow.display_name } : null,
    team: teamRow ? { name: teamRow.name, leader: teamRow.leader_name } : null,
    department: departmentRow?.name ?? null,
    evaluation,
    scorecard: versionRow
      ? {
          name: scorecardRow?.name ?? "Scorecard",
          version: versionRow.version,
          passThreshold: Number(versionRow.pass_threshold),
          definition,
        }
      : null,
    criteria,
    findings,
    review,
    openDisputes,
    history,
  };
}
