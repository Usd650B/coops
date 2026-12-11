"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import {
  rankingSettingsSchema,
  readRankingSettings,
} from "@/lib/performance/ranking";

type Result = { ok: true; message: string } | { ok: false; message: string };

/**
 * Saves how agents are ranked: the weight of each part of the performance score and the audited
 * calls an agent needs before they get a rank. Owners and admins only; the change, with the
 * settings before and after, goes to the audit log.
 */
export async function saveRankingSettings(
  orgId: string,
  input: unknown,
): Promise<Result> {
  if (!z.string().uuid().safeParse(orgId).success)
    return { ok: false, message: "Organization not found." };
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, "org.manage"))
    return {
      ok: false,
      message: "Only owners and admins can change how agents are ranked.",
    };
  const parsed = rankingSettingsSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the weights.",
    };
  const before = readRankingSettings(m.organization.ranking_settings);
  const { error } = await createAdminClient()
    .from("organizations")
    .update({ ranking_settings: parsed.data })
    .eq("id", orgId);
  if (error)
    return {
      ok: false,
      message: "Couldn't save the ranking settings. Try again.",
    };
  await audit({
    action: "org.ranking_changed",
    actorId: user.id,
    orgId,
    entityType: "organization",
    entityId: orgId,
    metadata: { before, after: parsed.data },
  });
  revalidatePath(`/app/${m.organization.slug}`, "layout");
  return { ok: true, message: "Saved. Ranks now use these settings." };
}
