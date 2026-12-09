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
import type { Json } from "@/lib/supabase/database.types";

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
const DENIED = { ok: false, message: "You don't have permission to do that." } as const;

function refresh(slug: string) {
  revalidatePath(`/app/${slug}/settings/scorecards`, "layout");
}

async function insertVersion(
  orgId: string,
  scorecardId: string,
  userId: string,
  definition: Definition,
  passThreshold: number,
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
    return { ok: false, message: "Up to 25 scorecards. Archive one you no longer use." };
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
});
export type PublishInput = z.input<typeof publishSchema>;

export async function publishScorecard(
  orgId: string,
  scorecardId: string,
  input: PublishInput,
): Promise<
  { ok: true; version: number } | { ok: false; message: string; issues?: string[] }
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

  const { name, description, passThreshold, definition } = parsed.data;
  let v: { id: string; version: number };
  try {
    v = await insertVersion(orgId, scorecardId, ctx.user.id, definition, passThreshold);
  } catch (err) {
    logger.error("scorecards.publish_failed", { err: String(err) });
    return { ok: false, message: "Could not save. Try again." };
  }
  await admin
    .from("scorecards")
    .update({ name, description: description || null, current_version_id: v.id })
    .eq("id", scorecardId);
  await audit({
    action: "scorecard.published",
    actorId: ctx.user.id,
    orgId,
    entityType: "scorecard",
    entityId: scorecardId,
    metadata: { version: v.version },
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
  if (error) return { ok: false, message: "Could not change the default. Try again." };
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
    .update(archived ? { archived: true, is_default: false } : { archived: false })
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
