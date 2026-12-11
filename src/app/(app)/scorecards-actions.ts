"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  definitionSchema,
  maxScore,
  type Definition,
} from "@/lib/scorecards/definition";
import { BLANK_DEFINITION, TEMPLATES } from "@/lib/scorecards/templates";
import { EVERY_CALL } from "@/lib/scorecards/select";
import { orgUtcOffsetHours } from "@/lib/analytics/period";
import type { Json } from "@/lib/supabase/database.types";
import {
  documentSheets,
  documentType,
  ExtractError,
  extractDocumentText,
  MAX_DOCUMENT_BYTES,
} from "@/lib/documents/extract";
import {
  scorecardFromRows,
  type ImportedScorecard,
} from "@/lib/scorecards/import";
import {
  ScorecardImportError,
  scorecardFromText,
} from "@/lib/scorecards/import-ai";

/**
 * Scorecards. Every save publishes a new immutable version; scores keep pointing at the
 * version that produced them. Writes use the service role after a permission check.
 */

async function guard(orgId: string) {
  if (!z.string().uuid().safeParse(orgId).success) return null;
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, "scorecards.manage")) return null;
  return { user, org: m.organization };
}

type Result = { ok: true; message?: string } | { ok: false; message: string };
const DENIED = {
  ok: false,
  message: "You don't have permission to do that.",
} as const;

function refresh(slug: string) {
  revalidatePath(`/app/${slug}/scorecards`, "layout");
  revalidatePath(`/app/${slug}/documents`, "layout");
}

async function insertVersion(
  orgId: string,
  scorecardId: string,
  userId: string,
  definition: Definition,
  passThreshold: number,
  effectiveFrom: string = EVERY_CALL,
) {
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: last } = await admin
      .from("scorecard_versions")
      .select("version")
      .eq("scorecard_id", scorecardId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await admin
      .from("scorecard_versions")
      .insert({
        scorecard_id: scorecardId,
        org_id: orgId,
        version: (last?.version ?? 0) + 1,
        definition: definition as unknown as Json,
        pass_threshold: passThreshold,
        max_score: maxScore(definition),
        effective_from: effectiveFrom,
        created_by: userId,
      })
      .select("id, version")
      .single();
    if (!error) return data;
    if (error.code !== "23505") throw error;
  }
  throw new Error("Could not publish the scorecard version.");
}

export async function createScorecard(
  orgId: string,
  templateId: string,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  const template = TEMPLATES.find((t) => t.id === templateId);
  if (!template && templateId !== "blank")
    return { ok: false, message: "Choose a template or start blank." };

  const admin = createAdminClient();
  const { count } = await admin
    .from("scorecards")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("archived", false);
  if ((count ?? 0) >= 25)
    return {
      ok: false,
      message: "Up to 25 scorecards. Archive one you no longer use.",
    };
  const { count: defaults } = await admin
    .from("scorecards")
    .select("id", { count: "exact", head: true })
    .eq("org_id", orgId)
    .eq("is_default", true);

  const { data: card, error } = await admin
    .from("scorecards")
    .insert({
      org_id: orgId,
      name: template?.name ?? "Untitled scorecard",
      description: template?.description ?? null,
      is_default: (defaults ?? 0) === 0,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !card) {
    logger.error("scorecards.create_failed", { err: String(error?.message) });
    return { ok: false, message: "Could not create the scorecard. Try again." };
  }
  try {
    const v = await insertVersion(
      orgId,
      card.id,
      ctx.user.id,
      template?.definition ?? BLANK_DEFINITION,
      template?.passThreshold ?? 80,
    );
    await admin
      .from("scorecards")
      .update({ current_version_id: v.id })
      .eq("id", card.id);
  } catch (err) {
    await admin.from("scorecards").delete().eq("id", card.id);
    logger.error("scorecards.create_failed", { err: String(err) });
    return { ok: false, message: "Could not create the scorecard. Try again." };
  }
  await audit({
    action: "scorecard.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: card.id,
    metadata: { template: templateId },
  });
  refresh(ctx.org.slug);
  return { ok: true, id: card.id };
}

const publishSchema = z.object({
  name: z.string().trim().min(1, "Give the scorecard a name").max(80),
  description: z.string().trim().max(500).default(""),
  passThreshold: z.coerce
    .number()
    .min(0, "Pass mark is between 0 and 100")
    .max(100, "Pass mark is between 0 and 100"),
  definition: definitionSchema,
  /**
   * The local date (YYYY-MM-DD) from which calls are scored with this version, or null for
   * every call, whenever it was made.
   */
  effectiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date the version starts")
    .nullable()
    .default(null),
});
export type PublishInput = z.input<typeof publishSchema>;

const DAY = 86_400_000;

/** Midnight of a local date in the organization's time zone, as an ISO time. */
function localMidnight(
  date: string,
  country: string | null | undefined,
): string | null {
  const [y, m, d] = date.split("-").map(Number);
  const utc = Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1);
  if (!Number.isFinite(utc)) return null;
  return new Date(utc - orgUtcOffsetHours(country) * 3_600_000).toISOString();
}

export async function publishScorecard(
  orgId: string,
  scorecardId: string,
  input: PublishInput,
): Promise<
  | { ok: true; version: number }
  | { ok: false; message: string; issues?: string[] }
> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!z.string().uuid().safeParse(scorecardId).success) return DENIED;
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) {
    const issues = [...new Set(parsed.error.issues.map((i) => i.message))];
    return { ok: false, message: issues[0] ?? "Check the scorecard.", issues };
  }
  const admin = createAdminClient();
  const { data: card } = await admin
    .from("scorecards")
    .select("id, archived")
    .eq("id", scorecardId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!card) return { ok: false, message: "Scorecard not found." };
  if (card.archived)
    return { ok: false, message: "Restore the scorecard before editing it." };

  const { name, description, passThreshold, definition, effectiveDate } =
    parsed.data;
  let effectiveFrom = EVERY_CALL;
  if (effectiveDate) {
    const at = localMidnight(effectiveDate, ctx.org.country);
    if (!at || Math.abs(Date.parse(at) - Date.now()) > 366 * DAY)
      return {
        ok: false,
        message: "Pick a start date within a year of today.",
      };
    effectiveFrom = at;
  }
  let v: { id: string; version: number };
  try {
    v = await insertVersion(
      orgId,
      scorecardId,
      ctx.user.id,
      definition,
      passThreshold,
      effectiveFrom,
    );
  } catch (err) {
    logger.error("scorecards.publish_failed", { err: String(err) });
    return { ok: false, message: "Could not save. Try again." };
  }
  await admin
    .from("scorecards")
    .update({
      name,
      description: description || null,
      current_version_id: v.id,
    })
    .eq("id", scorecardId);
  await audit({
    action: "scorecard.published",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: scorecardId,
    metadata: {
      version: v.version,
      effective_from: effectiveDate ? effectiveFrom : "every_call",
      critical_rule: definition.critical_rule ?? "zero_score",
    },
  });
  refresh(ctx.org.slug);
  return { ok: true, version: v.version };
}

export async function setDefaultScorecard(
  orgId: string,
  scorecardId: string,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!z.string().uuid().safeParse(scorecardId).success) return DENIED;
  const admin = createAdminClient();
  const { data: card } = await admin
    .from("scorecards")
    .select("id, archived")
    .eq("id", scorecardId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!card || card.archived)
    return { ok: false, message: "Scorecard not found." };
  await admin
    .from("scorecards")
    .update({ is_default: false })
    .eq("org_id", orgId)
    .eq("is_default", true);
  const { error } = await admin
    .from("scorecards")
    .update({ is_default: true })
    .eq("id", scorecardId);
  if (error)
    return { ok: false, message: "Could not change the default. Try again." };
  await audit({
    action: "scorecard.set_default",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: scorecardId,
  });
  refresh(ctx.org.slug);
  return { ok: true, message: "New calls will be graded with this scorecard." };
}

export async function setScorecardArchived(
  orgId: string,
  scorecardId: string,
  archived: boolean,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!z.string().uuid().safeParse(scorecardId).success) return DENIED;
  const { data, error } = await createAdminClient()
    .from("scorecards")
    .update(
      archived ? { archived: true, is_default: false } : { archived: false },
    )
    .eq("id", scorecardId)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "Scorecard not found." };
  await audit({
    action: archived ? "scorecard.archived" : "scorecard.restored",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: scorecardId,
  });
  refresh(ctx.org.slug);
  return { ok: true };
}

export type UploadScorecardResult =
  | { ok: boolean; message: string; id?: string }
  | undefined;

/**
 * Upload the organization's scorecard as a spreadsheet or PDF. A sheet in the Coops template
 * layout is read directly; anything else is read by the AI. The result becomes the default.
 */
export async function uploadScorecard(
  _prev: UploadScorecardResult,
  formData: FormData,
): Promise<UploadScorecardResult> {
  const orgId = String(formData.get("orgId") ?? "");
  const file = formData.get("file");
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: "Choose your scorecard file." };
  const type = documentType(file.name);
  if (!type || type === "docx" || type === "md")
    return {
      ok: false,
      message: "Upload the scorecard as Excel (.xlsx), CSV or PDF.",
    };
  if (file.size > MAX_DOCUMENT_BYTES)
    return { ok: false, message: "Files can be up to 4 MB." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  let imported: ImportedScorecard | null = null;
  let viaAi = false;
  try {
    for (const rows of (await documentSheets(type, bytes)) ?? []) {
      imported = scorecardFromRows(rows);
      if (imported) break;
    }
    if (!imported) {
      const { text } = await extractDocumentText(type, bytes);
      imported = await scorecardFromText(text);
      viaAi = true;
    }
  } catch (e) {
    if (e instanceof ExtractError || e instanceof ScorecardImportError)
      return { ok: false, message: e.message };
    logger.error("scorecards.upload_failed", { err: String(e) });
    return { ok: false, message: "This file couldn't be read." };
  }

  const name =
    imported.name ||
    file.name.replace(/\.[^.]+$/, "").slice(0, 120) ||
    "Scorecard";
  const admin = createAdminClient();
  const { data: card, error } = await admin
    .from("scorecards")
    .insert({
      org_id: orgId,
      name,
      description: `Uploaded from ${file.name.slice(0, 200)}`,
      is_default: false,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !card) {
    logger.error("scorecards.upload_failed", { err: String(error?.message) });
    return { ok: false, message: "Could not save the scorecard. Try again." };
  }
  try {
    const v = await insertVersion(
      orgId,
      card.id,
      ctx.user.id,
      imported.definition,
      imported.passThreshold,
    );
    await admin
      .from("scorecards")
      .update({ is_default: false })
      .eq("org_id", orgId)
      .eq("is_default", true);
    await admin
      .from("scorecards")
      .update({ current_version_id: v.id, is_default: true })
      .eq("id", card.id);
  } catch (err) {
    await admin.from("scorecards").delete().eq("id", card.id);
    logger.error("scorecards.upload_failed", { err: String(err) });
    return { ok: false, message: "Could not save the scorecard. Try again." };
  }
  await audit({
    action: "scorecard.uploaded",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: card.id,
    metadata: { file_type: type, read_by_ai: viaAi },
  });
  refresh(ctx.org.slug);
  const count = imported.definition.sections.reduce(
    (n, s) => n + s.criteria.length,
    0,
  );
  return {
    ok: true,
    id: card.id,
    message: `${name}: ${count} criteria found. It is now your default scorecard.`,
  };
}

const scopeSchema = z.object({
  departmentIds: z.array(z.string().uuid()).max(50).default([]),
  callTypes: z
    .array(
      z.string().trim().min(1).max(60, "Call types are up to 60 characters"),
    )
    .max(20, "Up to 20 call types")
    .default([]),
  complianceRuleIds: z.array(z.string().uuid()).max(60).default([]),
});
export type ScopeInput = z.input<typeof scopeSchema>;

/**
 * Where a scorecard applies (departments and call types; empty means everywhere) and which
 * compliance rules it checks (empty means every active rule). Not versioned: it takes effect
 * for the next audit.
 */
export async function setScorecardScope(
  orgId: string,
  scorecardId: string,
  input: ScopeInput,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!z.string().uuid().safeParse(scorecardId).success) return DENIED;
  const parsed = scopeSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the choices.",
    };
  const admin = createAdminClient();
  const unique = <T>(xs: T[]) => [...new Set(xs)];
  const departmentIds = unique(parsed.data.departmentIds);
  const ruleIds = unique(parsed.data.complianceRuleIds);
  const seen = new Set<string>();
  const callTypes = parsed.data.callTypes.filter((t) => {
    const k = t.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const [{ data: depts }, { data: rules }] = await Promise.all([
    departmentIds.length
      ? admin
          .from("departments")
          .select("id")
          .eq("org_id", orgId)
          .in("id", departmentIds)
      : Promise.resolve({ data: [] as { id: string }[] }),
    ruleIds.length
      ? admin
          .from("compliance_rules")
          .select("id")
          .eq("org_id", orgId)
          .in("id", ruleIds)
      : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  if (
    (depts?.length ?? 0) !== departmentIds.length ||
    (rules?.length ?? 0) !== ruleIds.length
  )
    return {
      ok: false,
      message: "Some of those choices no longer exist. Reload the page.",
    };

  const { data, error } = await admin
    .from("scorecards")
    .update({
      department_ids: departmentIds,
      call_types: callTypes,
      compliance_rule_ids: ruleIds,
    })
    .eq("id", scorecardId)
    .eq("org_id", orgId)
    .select("id")
    .maybeSingle();
  if (error || !data)
    return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: "scorecard.scope_changed",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: scorecardId,
    metadata: {
      department_ids: departmentIds,
      call_types: callTypes,
      compliance_rule_ids: ruleIds,
    },
  });
  refresh(ctx.org.slug);
  return { ok: true, message: "Saved. The next audits use these settings." };
}
