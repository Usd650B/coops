"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can, type Permission } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { fieldErrors } from "@/lib/validation/auth";
import type { FormState } from "@/app/(auth)/actions";

/** Agents and custom vocabulary. Writes go through the user's client, so RLS also applies. */

async function guard(orgId: string, permission: Permission) {
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, permission)) return null;
  return { user, org: m.organization };
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

const agentSchema = z.object({
  orgId: z.string().uuid(),
  agentId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  displayName: z.string().trim().min(1, "Enter the agent's name").max(120),
  externalId: optional(64).refine(
    (v) => v === null || /^[\w.-]+$/.test(v),
    "Letters, digits, dot, dash or underscore only",
  ),
  filenamePattern: optional(64).refine(
    (v) => v === null || v.length >= 2,
    "At least 2 characters",
  ),
  userId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export async function saveAgent(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = agentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const ctx = await guard(d.orgId, "agents.manage");
  if (!ctx) return { message: "You don't have permission to manage agents." };

  const supabase = await createClient();
  if (d.userId) {
    const { data: member } = await supabase
      .from("org_members")
      .select("user_id")
      .eq("org_id", d.orgId)
      .eq("user_id", d.userId)
      .maybeSingle();
    if (!member)
      return {
        errors: { userId: "That person isn't a member of this organization." },
      };
  }
  const row = {
    org_id: d.orgId,
    display_name: d.displayName,
    external_id: d.externalId,
    filename_pattern: d.filenamePattern,
    user_id: d.userId ?? null,
  };
  const { error } = d.agentId
    ? await supabase
        .from("agents")
        .update(row)
        .eq("id", d.agentId)
        .eq("org_id", d.orgId)
    : await supabase.from("agents").insert(row);
  if (error?.code === "23505") {
    return {
      errors: error.message.includes("user")
        ? { userId: "That person is already linked to another agent." }
        : { externalId: "Another agent already uses this ID." },
    };
  }
  if (error) return { message: "Couldn't save the agent." };
  await audit({
    action: d.agentId ? "agent.updated" : "agent.created",
    actorId: ctx.user.id,
    orgId: d.orgId,
    entityType: "agent",
    entityId: d.agentId,
  });
  revalidatePath(`/app/${ctx.org.slug}/settings/agents`);
  return {
    ok: true,
    message: d.agentId ? "Agent updated." : `${d.displayName} added.`,
  };
}

export async function setAgentArchived(
  orgId: string,
  agentId: string,
  archived: boolean,
) {
  const ctx = await guard(orgId, "agents.manage");
  if (!ctx)
    return {
      ok: false,
      message: "You don't have permission to manage agents.",
    };
  const supabase = await createClient();
  const { error } = await supabase
    .from("agents")
    .update({ archived })
    .eq("id", agentId)
    .eq("org_id", orgId);
  if (error) return { ok: false, message: "Couldn't update the agent." };
  await audit({
    action: archived ? "agent.archived" : "agent.restored",
    actorId: ctx.user.id,
    orgId,
    entityType: "agent",
    entityId: agentId,
  });
  revalidatePath(`/app/${ctx.org.slug}/settings/agents`);
  return {
    ok: true,
    message: archived
      ? "Agent archived. Their calls are kept."
      : "Agent restored.",
  };
}

/** Accepts one term per line (or comma-separated). Existing terms are skipped. */
export async function addVocabulary(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const orgId = String(formData.get("orgId") ?? "");
  const raw = String(formData.get("terms") ?? "");
  const category =
    String(formData.get("category") ?? "")
      .trim()
      .slice(0, 40) || null;
  if (!z.string().uuid().safeParse(orgId).success)
    return { message: "Invalid request." };
  const ctx = await guard(orgId, "vocabulary.manage");
  if (!ctx) return { message: "You don't have permission to edit vocabulary." };

  const entered = raw
    .split(/[\n,;]+/)
    .map((t) => t.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  const valid = entered.filter(
    (t) => t.length >= 2 && t.length <= 60 && t.split(" ").length <= 6,
  );
  const invalid = entered.length - valid.length;
  // Keep the first spelling of each term (case-insensitive).
  const byKey = new Map<string, string>();
  for (const t of valid) {
    if (!byKey.has(t.toLowerCase())) byKey.set(t.toLowerCase(), t);
  }
  const terms = [...byKey.values()];
  if (terms.length === 0)
    return {
      errors: {
        terms: "Enter at least one term (2–60 characters, up to 6 words).",
      },
      values: { terms: raw },
    };
  if (terms.length > 200)
    return {
      errors: { terms: "Add up to 200 terms at a time." },
      values: { terms: raw },
    };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("custom_vocabulary")
    .select("term")
    .eq("org_id", orgId);
  const have = new Set((existing ?? []).map((e) => e.term.toLowerCase()));
  const fresh = terms.filter((t) => !have.has(t.toLowerCase()));
  if ((existing?.length ?? 0) + fresh.length > 200) {
    return {
      message:
        "Vocabulary is limited to 200 terms per organization (the provider's limit).",
      values: { terms: raw },
    };
  }
  if (fresh.length) {
    const { error } = await supabase.from("custom_vocabulary").insert(
      fresh.map((term) => ({
        org_id: orgId,
        term,
        category,
        created_by: ctx.user.id,
      })),
    );
    if (error)
      return { message: "Couldn't save the terms.", values: { terms: raw } };
    await audit({
      action: "vocabulary.added",
      actorId: ctx.user.id,
      orgId,
      metadata: { count: fresh.length },
    });
  }
  revalidatePath(`/app/${ctx.org.slug}/settings/vocabulary`);
  const skipped = terms.length - fresh.length;
  const notes = [
    skipped ? `${skipped} already there` : "",
    invalid
      ? `${invalid} skipped (each needs 2–60 characters, up to 6 words)`
      : "",
  ].filter(Boolean);
  return {
    ok: true,
    message: `${fresh.length} term${fresh.length === 1 ? "" : "s"} added${notes.length ? `, ${notes.join(", ")}` : ""}.`,
  };
}

export async function deleteVocabularyTerm(orgId: string, termId: string) {
  const ctx = await guard(orgId, "vocabulary.manage");
  if (!ctx)
    return {
      ok: false,
      message: "You don't have permission to edit vocabulary.",
    };
  const supabase = await createClient();
  const { error } = await supabase
    .from("custom_vocabulary")
    .delete()
    .eq("id", termId)
    .eq("org_id", orgId);
  if (error) return { ok: false, message: "Couldn't remove the term." };
  revalidatePath(`/app/${ctx.org.slug}/settings/vocabulary`);
  return { ok: true };
}
