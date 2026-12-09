"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  connectorFor,
  ConnectorError,
  CONNECTOR_LABELS,
} from "@/lib/connectors";
import type { ConnectorKind } from "@/lib/connectors";
import { logger } from "@/lib/logger";
import {
  MAX_IMPORT_ROWS,
  planAgentImport,
  rowsFromPlatform,
  type ExistingAgent,
  type ImportPlan,
  type ImportRow,
  type Member,
  type RowResult,
} from "@/lib/agents/import";
import type { AgentSource } from "@/lib/supabase/database.types";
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
    (v) => v === null || /^[\w.@+-]+$/.test(v),
    "Letters, digits and . _ - @ + only",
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

// ---------------------------------------------------------------------------
// Bulk import: spreadsheet rows, or users read from a connected phone system
// ---------------------------------------------------------------------------

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function importContext(supabase: Supabase, orgId: string) {
  const [{ data: agents }, { data: members }] = await Promise.all([
    supabase
      .from("agents")
      .select(
        "id, display_name, external_id, filename_pattern, platform_user_id, user_id, archived",
      )
      .eq("org_id", orgId),
    supabase
      .from("org_members")
      .select("user_id, profile:profiles(email)")
      .eq("org_id", orgId),
  ]);
  const people: Member[] = (
    (members ?? []) as unknown as {
      user_id: string;
      profile: { email: string } | null;
    }[]
  )
    .filter((m) => m.profile?.email)
    .map((m) => ({ id: m.user_id, email: m.profile!.email }));
  return { existing: (agents ?? []) as ExistingAgent[], members: people };
}

/** Writes a plan. Returns how many rows failed to save (e.g. a concurrent edit took an ID). */
async function applyPlan(
  supabase: Supabase,
  orgId: string,
  plan: ImportPlan,
): Promise<{ failed: RowResult[] }> {
  const failed: RowResult[] = [];
  const nameOf = new Map(plan.results.map((r) => [r.line, r.name]));
  for (let i = 0; i < plan.adds.length; i += 500) {
    const chunk = plan.adds.slice(i, i + 500);
    const { error } = await supabase
      .from("agents")
      .insert(chunk.map((a) => ({ ...a.agent, org_id: orgId })));
    if (!error) continue;
    // Fall back to one at a time so one bad row doesn't sink the rest.
    for (const a of chunk) {
      const { error: e } = await supabase
        .from("agents")
        .insert({ ...a.agent, org_id: orgId });
      if (e)
        failed.push({
          line: a.line,
          name: a.agent.display_name,
          status: "error",
          note:
            e.code === "23505"
              ? "Its agent ID or login is already used by another agent"
              : "Couldn't save",
        });
    }
  }
  for (let i = 0; i < plan.updates.length; i += 10) {
    await Promise.all(
      plan.updates.slice(i, i + 10).map(async (u) => {
        const { error } = await supabase
          .from("agents")
          .update(u.patch)
          .eq("id", u.id)
          .eq("org_id", orgId);
        if (error)
          failed.push({
            line: u.line,
            name: nameOf.get(u.line) ?? "",
            status: "error",
            note:
              error.code === "23505"
                ? "Its agent ID or login is already used by another agent"
                : "Couldn't save",
          });
      }),
    );
  }
  return { failed };
}

export type ImportOutcome =
  | {
      ok: true;
      message: string;
      added: number;
      updated: number;
      unchanged: number;
      errors: RowResult[];
    }
  | { ok: false; message: string };

function summarize(
  plan: ImportPlan,
  failed: RowResult[],
): Extract<ImportOutcome, { ok: true }> {
  const failedLines = new Set(failed.map((f) => f.line));
  const added = plan.adds.filter((a) => !failedLines.has(a.line)).length;
  const updated = plan.updates.filter((u) => !failedLines.has(u.line)).length;
  const errors = [
    ...plan.results.filter((r) => r.status === "error"),
    ...failed,
  ].sort((a, b) => a.line - b.line);
  const parts = [
    `${added} added`,
    `${updated} updated`,
    plan.counts.same ? `${plan.counts.same} already up to date` : "",
    errors.length ? `${errors.length} skipped` : "",
  ].filter(Boolean);
  return {
    ok: true,
    message: `Import done: ${parts.join(", ")}.`,
    added,
    updated,
    unchanged: plan.counts.same,
    errors,
  };
}

const importRowSchema = z.object({
  line: z.number().int().min(1).max(100_000),
  name: z.string().max(300),
  externalId: z.string().max(300).nullable(),
  filenamePattern: z.string().max(300).nullable(),
  email: z.string().max(320).nullable(),
});

/** Imports rows read from a spreadsheet in the browser. Re-checked here against fresh data. */
export async function importAgentRows(
  orgId: string,
  rows: unknown,
): Promise<ImportOutcome> {
  if (!z.string().uuid().safeParse(orgId).success)
    return { ok: false, message: "Invalid request." };
  const parsed = z.array(importRowSchema).max(MAX_IMPORT_ROWS).safeParse(rows);
  if (!parsed.success)
    return {
      ok: false,
      message: `The file couldn't be read. Import up to ${MAX_IMPORT_ROWS} agents at a time.`,
    };
  if (!parsed.data.length)
    return { ok: false, message: "There are no agents in the file." };
  const ctx = await guard(orgId, "agents.manage");
  if (!ctx)
    return {
      ok: false,
      message: "You don't have permission to manage agents.",
    };

  const supabase = await createClient();
  const { existing, members } = await importContext(supabase, orgId);
  const plan = planAgentImport(
    existing,
    parsed.data.map((r): ImportRow => ({ ...r, platformUserId: null })),
    { source: "spreadsheet", overwriteIds: true, members },
  );
  const { failed } = await applyPlan(supabase, orgId, plan);
  const out = summarize(plan, failed);
  await audit({
    action: "agents.imported",
    actorId: ctx.user.id,
    orgId,
    entityType: "agent",
    metadata: {
      source: "spreadsheet",
      added: out.added,
      updated: out.updated,
      skipped: out.errors.length,
    },
  });
  revalidatePath(`/app/${ctx.org.slug}/settings/agents`);
  return out;
}

async function readPlatformUsers(orgId: string, connectionId: string) {
  if (!z.string().uuid().safeParse(connectionId).success)
    return { error: "Connection not found." } as const;
  const { data: conn } = await createAdminClient()
    .from("phone_connections")
    .select("id, org_id, kind, name, config, secret_ciphertext")
    .eq("id", connectionId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!conn) return { error: "Connection not found." } as const;
  try {
    const users = await connectorFor(conn).listAgents();
    return { conn, users } as const;
  } catch (err) {
    if (err instanceof ConnectorError) return { error: err.message } as const;
    logger.error("agents.platform_list_failed", {
      tenant_id: orgId,
      err: String(err),
    });
    return {
      error: "Couldn't read the agents from the phone system. Try again.",
    } as const;
  }
}

export type PlatformPreview =
  | {
      ok: true;
      system: string;
      agents: {
        platformUserId: string;
        name: string;
        username: string | null;
        status: RowResult["status"];
        note?: string;
      }[];
    }
  | { ok: false; message: string };

/** Lists the phone system's users and what importing each would do. Writes nothing. */
export async function previewPlatformAgents(
  orgId: string,
  connectionId: string,
): Promise<PlatformPreview> {
  const ctx = await guard(orgId, "agents.manage");
  if (!ctx)
    return {
      ok: false,
      message: "You don't have permission to manage agents.",
    };
  const read = await readPlatformUsers(orgId, connectionId);
  if ("error" in read) return { ok: false, message: read.error! };
  const system = CONNECTOR_LABELS[read.conn.kind as ConnectorKind];
  if (!read.users.length)
    return {
      ok: false,
      message: `${system} returned no users. Check that the connection can list users.`,
    };
  const supabase = await createClient();
  const { existing, members } = await importContext(supabase, orgId);
  const rows = rowsFromPlatform(read.users);
  const plan = planAgentImport(existing, rows, {
    source: read.conn.kind as AgentSource,
    overwriteIds: false,
    members,
  });
  const byLine = new Map(plan.results.map((r) => [r.line, r]));
  return {
    ok: true,
    system,
    agents: read.users
      .map((u, i) => {
        const r = byLine.get(i + 1)!;
        return {
          platformUserId: u.platformUserId,
          name: rows[i]!.name,
          username: u.username,
          status: r.status,
          note: r.note,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Imports the chosen phone-system users (read again from the platform, not from the browser). */
export async function importPlatformAgents(
  orgId: string,
  connectionId: string,
  platformUserIds: unknown,
): Promise<ImportOutcome> {
  const ids = z
    .array(z.string().min(1).max(128))
    .min(1)
    .max(5000)
    .safeParse(platformUserIds);
  if (!ids.success) return { ok: false, message: "Choose at least one agent." };
  const ctx = await guard(orgId, "agents.manage");
  if (!ctx)
    return {
      ok: false,
      message: "You don't have permission to manage agents.",
    };
  const read = await readPlatformUsers(orgId, connectionId);
  if ("error" in read) return { ok: false, message: read.error! };

  const wanted = new Set(ids.data);
  const supabase = await createClient();
  const { existing, members } = await importContext(supabase, orgId);
  const plan = planAgentImport(
    existing,
    rowsFromPlatform(read.users.filter((u) => wanted.has(u.platformUserId))),
    { source: read.conn.kind as AgentSource, overwriteIds: false, members },
  );
  const { failed } = await applyPlan(supabase, orgId, plan);
  const out = summarize(plan, failed);
  await audit({
    action: "agents.imported",
    actorId: ctx.user.id,
    orgId,
    entityType: "agent",
    metadata: {
      source: read.conn.kind,
      connection_id: connectionId,
      added: out.added,
      updated: out.updated,
      skipped: out.errors.length,
    },
  });
  revalidatePath(`/app/${ctx.org.slug}/settings/agents`);
  return out;
}
