"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { keyFromLabel } from "@/lib/scorecards/definition";
import {
  evaluationPassed,
  failsCall,
  reviewOutcome,
  type ReviewVerdict,
} from "@/lib/compliance/findings";
import { RULE_TEMPLATES } from "@/lib/compliance/templates";

/**
 * Compliance rules and the review of findings. Writes use the service role after a permission
 * check; row-level security keeps reads inside the organization.
 */

type Result = { ok: true; message?: string } | { ok: false; message: string };
const DENIED = {
  ok: false,
  message: "You don't have permission to do that.",
} as const;

async function guard(orgId: string, permission: Permission) {
  if (!z.string().uuid().safeParse(orgId).success) return null;
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, permission)) return null;
  return { user, org: m.organization };
}

const CATEGORIES = [
  "verification",
  "disclosure",
  "accuracy",
  "privacy",
  "procedure",
  "prohibited",
  "escalation",
  "other",
] as const;
const SEVERITIES = ["critical", "high", "medium", "low"] as const;

const ruleSchema = z.object({
  title: z.string().trim().min(2, "Name the rule").max(160),
  description: z
    .string()
    .trim()
    .min(10, "Describe what the agent must or must not do")
    .max(2000),
  category: z.enum(CATEGORIES),
  severity: z.enum(SEVERITIES),
  recommendedAction: z.string().trim().max(500).default(""),
  failsCall: z.boolean(),
  active: z.boolean().default(true),
});
export type RuleInput = z.input<typeof ruleSchema>;

/** Creates a rule, or updates one when ruleId is given. A rule's key never changes. */
export async function saveComplianceRule(
  orgId: string,
  ruleId: string | null,
  input: RuleInput,
): Promise<Result> {
  const ctx = await guard(orgId, "scorecards.manage");
  if (!ctx) return DENIED;
  const parsed = ruleSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the rule.",
    };
  const r = parsed.data;
  const admin = createAdminClient();
  const fields = {
    title: r.title,
    description: r.description,
    category: r.category,
    severity: r.severity,
    recommended_action: r.recommendedAction,
    fails_call: r.failsCall,
    active: r.active,
  };

  if (ruleId) {
    if (!z.string().uuid().safeParse(ruleId).success) return DENIED;
    const { data, error } = await admin
      .from("compliance_rules")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", ruleId)
      .eq("org_id", orgId)
      .select("id, key")
      .maybeSingle();
    if (error || !data)
      return { ok: false, message: "Couldn't save the rule. Try again." };
    await audit({
      action: "compliance_rule.updated",
      actorId: ctx.user.id,
      orgId,
      entityType: "compliance_rule",
      entityId: data.id,
      metadata: {
        key: data.key,
        severity: r.severity,
        fails_call: r.failsCall,
        active: r.active,
      },
    });
  } else {
    const { data: existing } = await admin
      .from("compliance_rules")
      .select("key")
      .eq("org_id", orgId);
    if ((existing?.length ?? 0) >= 60)
      return {
        ok: false,
        message: "Up to 60 rules. Switch off or edit one you no longer use.",
      };
    const key = keyFromLabel(
      r.title,
      (existing ?? []).map((x) => x.key),
    );
    const { data, error } = await admin
      .from("compliance_rules")
      .insert({ ...fields, org_id: orgId, key, created_by: ctx.user.id })
      .select("id")
      .single();
    if (error || !data) {
      logger.error("compliance.rule_create_failed", { err: error?.message });
      return { ok: false, message: "Couldn't add the rule. Try again." };
    }
    await audit({
      action: "compliance_rule.created",
      actorId: ctx.user.id,
      orgId,
      entityType: "compliance_rule",
      entityId: data.id,
      metadata: { key, severity: r.severity, fails_call: r.failsCall },
    });
  }
  revalidatePath(`/app/${ctx.org.slug}/compliance`);
  return {
    ok: true,
    message: ruleId ? "Rule saved." : "Rule added. New audits check it.",
  };
}

/** Adds starter rules from the templates, skipping any the organization already has. */
export async function addRuleTemplates(
  orgId: string,
  keys: string[],
): Promise<Result> {
  const ctx = await guard(orgId, "scorecards.manage");
  if (!ctx) return DENIED;
  const picked = RULE_TEMPLATES.filter((t) => keys.includes(t.key));
  if (!picked.length) return { ok: false, message: "Pick at least one rule." };
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("compliance_rules")
    .select("key")
    .eq("org_id", orgId);
  const taken = new Set((existing ?? []).map((x) => x.key));
  const rows = picked
    .filter((t) => !taken.has(t.key))
    .map((t) => ({
      org_id: orgId,
      key: t.key,
      title: t.title,
      description: t.description,
      category: t.category,
      severity: t.severity,
      recommended_action: t.recommendedAction,
      fails_call: t.failsCall,
      created_by: ctx.user.id,
    }));
  if (!rows.length)
    return { ok: true, message: "Those rules are already set up." };
  const { error } = await admin.from("compliance_rules").insert(rows);
  if (error)
    return { ok: false, message: "Couldn't add the rules. Try again." };
  await audit({
    action: "compliance_rule.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "compliance_rule",
    metadata: { keys: rows.map((r) => r.key), from: "template" },
  });
  revalidatePath(`/app/${ctx.org.slug}/compliance`);
  return {
    ok: true,
    message: `${rows.length} ${rows.length === 1 ? "rule" : "rules"} added. Edit the wording to match your procedures.`,
  };
}

export async function setComplianceRuleActive(
  orgId: string,
  ruleId: string,
  active: boolean,
): Promise<Result> {
  const ctx = await guard(orgId, "scorecards.manage");
  if (!ctx) return DENIED;
  if (!z.string().uuid().safeParse(ruleId).success) return DENIED;
  const { data, error } = await createAdminClient()
    .from("compliance_rules")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", ruleId)
    .eq("org_id", orgId)
    .select("key")
    .maybeSingle();
  if (error || !data)
    return { ok: false, message: "Couldn't update the rule." };
  await audit({
    action: active
      ? "compliance_rule.activated"
      : "compliance_rule.deactivated",
    actorId: ctx.user.id,
    orgId,
    entityType: "compliance_rule",
    entityId: ruleId,
    metadata: { key: data.key },
  });
  revalidatePath(`/app/${ctx.org.slug}/compliance`);
  return {
    ok: true,
    message: active
      ? "Rule switched on."
      : "Rule switched off. Past results stay.",
  };
}

const reviewSchema = z.object({
  verdict: z.enum(["pass", "fail", "not_applicable"]),
  note: z.string().trim().max(1000).default(""),
});

/**
 * A reviewer's verdict on a compliance finding: the agent followed the rule, broke it, or the
 * rule didn't apply. The AI's result is kept; the verdict is recorded next to it with the
 * reviewer and time, and the call's pass/fail and alerts follow the verdict. A verdict that
 * differs from the AI's result needs a reason.
 */
export async function reviewFinding(
  findingId: string,
  verdict: ReviewVerdict,
  note: string,
): Promise<Result> {
  if (!z.string().uuid().safeParse(findingId).success)
    return { ok: false, message: "Finding not found." };
  const parsed = reviewSchema.safeParse({ verdict, note });
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the decision.",
    };
  const admin = createAdminClient();
  const { data: finding } = await admin
    .from("compliance_findings")
    .select(
      "id, org_id, call_id, evaluation_id, rule_key, rule_title, severity, start_ms, status, review_status, reviewed_status",
    )
    .eq("id", findingId)
    .maybeSingle();
  if (!finding) return { ok: false, message: "Finding not found." };
  const ctx = await guard(finding.org_id, "reviews.score");
  if (!ctx) return DENIED;
  if (parsed.data.verdict !== finding.status && parsed.data.note.length < 5)
    return {
      ok: false,
      message: "Say why, so the decision can be checked later.",
    };

  const outcome = reviewOutcome(finding.status, parsed.data.verdict);
  const now = new Date().toISOString();
  const { error } = await admin
    .from("compliance_findings")
    .update({
      review_status: outcome.review_status,
      reviewed_status: outcome.reviewed_status,
      review_note: parsed.data.note || null,
      reviewed_by: ctx.user.id,
      reviewed_at: now,
    })
    .eq("id", findingId);
  if (error)
    return { ok: false, message: "Couldn't save the decision. Try again." };

  // The evaluation's compliance result and pass/fail follow the reviewed findings.
  const [{ data: rows }, { data: evaluation }] = await Promise.all([
    admin
      .from("compliance_findings")
      .select("status, reviewed_status, fails_call")
      .eq("evaluation_id", finding.evaluation_id),
    admin
      .from("evaluations")
      .select(
        "id, auto_failed, score_pct, passed, compliance_failed, scorecard_version_id",
      )
      .eq("id", finding.evaluation_id)
      .maybeSingle(),
  ]);
  let passedAfter: boolean | null = null;
  if (evaluation) {
    const { data: version } = await admin
      .from("scorecard_versions")
      .select("pass_threshold")
      .eq("id", evaluation.scorecard_version_id)
      .maybeSingle();
    const complianceFailed = failsCall(rows ?? []);
    passedAfter = evaluationPassed({
      autoFailed: evaluation.auto_failed,
      scorePct: Number(evaluation.score_pct),
      passThreshold: Number(version?.pass_threshold ?? 0),
      complianceFailed,
    });
    if (
      complianceFailed !== evaluation.compliance_failed ||
      passedAfter !== evaluation.passed
    )
      await admin
        .from("evaluations")
        .update({ compliance_failed: complianceFailed, passed: passedAfter })
        .eq("id", evaluation.id);
  }

  // Alerts follow the verdict: a serious breach raises one, anything else closes it.
  const alertKey = `compliance:${finding.rule_key}`;
  if (parsed.data.verdict === "fail") {
    if (finding.severity === "critical" || finding.severity === "high")
      await admin.from("alerts").upsert(
        {
          org_id: finding.org_id,
          call_id: finding.call_id,
          evaluation_id: finding.evaluation_id,
          criterion_key: alertKey,
          title: `Compliance rule failed: ${finding.rule_title}`.slice(0, 200),
          severity: "high" as const,
          start_ms: finding.start_ms,
        },
        { onConflict: "call_id,criterion_key", ignoreDuplicates: true },
      );
  } else
    await admin
      .from("alerts")
      .update({
        status: "resolved",
        resolved_by: ctx.user.id,
        resolved_at: now,
      })
      .eq("call_id", finding.call_id)
      .eq("criterion_key", alertKey)
      .neq("status", "resolved");

  await audit({
    action: `compliance_finding.${outcome.review_status}`,
    actorId: ctx.user.id,
    orgId: finding.org_id,
    entityType: "compliance_finding",
    entityId: findingId,
    metadata: {
      call_id: finding.call_id,
      evaluation_id: finding.evaluation_id,
      rule_key: finding.rule_key,
      ai_status: finding.status,
      verdict: parsed.data.verdict,
      previous_review: finding.review_status,
      previous_verdict: finding.reviewed_status,
      note: parsed.data.note || null,
      passed_before: evaluation?.passed ?? null,
      passed_after: passedAfter,
    },
  });
  revalidatePath(`/app/${ctx.org.slug}/compliance`);
  revalidatePath(`/app/${ctx.org.slug}/calls/${finding.call_id}`);
  return {
    ok: true,
    message:
      parsed.data.verdict === "fail"
        ? "Recorded as a breach."
        : parsed.data.verdict === "pass"
          ? "Recorded as no breach."
          : "Recorded as not applicable to this call.",
  };
}
