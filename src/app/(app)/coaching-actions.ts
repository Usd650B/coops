"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { MAX_FOCUS_AREAS, MAX_SESSION_CALLS, metRate } from "@/lib/coaching/coaching";

/**
 * Coaching: notes, focus areas and one-to-one sessions. Coaches (coaching.manage) write;
 * agents read what is shared with them and acknowledge sessions. Access is decided with
 * the user's own client (RLS); writes use the service role after these checks.
 */

type Fail = { ok: false; message: string };
type Result<T = object> = ({ ok: true; message?: string } & T) | Fail;

const uuid = z.string().uuid();
const DAY = 86_400_000;

async function membershipFor(orgId: string) {
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  return m ? { user, org: m.organization, role: m.role } : null;
}

/** An agent the user can see, and the user's membership in its organization. */
async function agentFor(agentId: string) {
  if (!uuid.safeParse(agentId).success) return null;
  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("agents")
    .select("id, org_id, display_name, user_id")
    .eq("id", agentId)
    .maybeSingle();
  if (!agent) return null;
  const ctx = await membershipFor(agent.org_id);
  return ctx ? { agent, ...ctx } : null;
}

async function coachFor(agentId: string) {
  const ctx = await agentFor(agentId);
  return ctx && can(ctx.role, "coaching.manage") ? ctx : null;
}

function refresh(orgSlug: string, agentId: string) {
  revalidatePath(`/app/${orgSlug}/coaching`);
  revalidatePath(`/app/${orgSlug}/coaching/agents/${agentId}`);
}

/** Calls (ids) that belong to this agent; anything else is dropped. */
async function agentCalls(agentId: string, callIds: string[]) {
  if (!callIds.length) return [];
  const { data } = await createAdminClient()
    .from("calls")
    .select("id")
    .eq("agent_id", agentId)
    .in("id", callIds);
  const ok = new Set((data ?? []).map((c) => c.id));
  return callIds.filter((id) => ok.has(id));
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
const noteSchema = z.object({
  body: z.string().trim().min(1, "Write the note first").max(2000, "Keep notes under 2,000 characters"),
  shared: z.boolean(),
  callId: uuid.nullish(),
  sessionId: uuid.nullish(),
});

export async function addCoachingNote(
  agentId: string,
  input: z.input<typeof noteSchema>,
): Promise<Result> {
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const ctx = await coachFor(agentId);
  if (!ctx) return { ok: false, message: "You can't coach this agent." };
  const { body, shared, callId, sessionId } = parsed.data;
  const admin = createAdminClient();
  if (callId && !(await agentCalls(agentId, [callId])).length)
    return { ok: false, message: "That call isn't one of this agent's." };
  if (sessionId) {
    const { data: s } = await admin
      .from("coaching_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("agent_id", agentId)
      .maybeSingle();
    if (!s) return { ok: false, message: "That session isn't this agent's." };
  }
  const { data, error } = await admin
    .from("coaching_notes")
    .insert({
      org_id: ctx.agent.org_id,
      agent_id: agentId,
      call_id: callId ?? null,
      session_id: sessionId ?? null,
      author_id: ctx.user.id,
      body,
      shared_with_agent: shared,
    })
    .select("id")
    .single();
  if (error) {
    logger.error("coaching.note_failed", { err: error.message });
    return { ok: false, message: "Couldn't save the note. Try again." };
  }
  await audit({
    action: "coaching.note_added",
    actorId: ctx.user.id,
    orgId: ctx.agent.org_id,
    entityType: "coaching_note",
    entityId: data.id,
    metadata: { agent_id: agentId, shared, call_id: callId ?? null },
  });
  refresh(ctx.org.slug, agentId);
  if (callId) revalidatePath(`/app/${ctx.org.slug}/calls/${callId}`);
  return { ok: true, message: shared ? "Note saved and shared with the agent." : "Private note saved." };
}

export async function deleteCoachingNote(noteId: string): Promise<Result> {
  if (!uuid.safeParse(noteId).success) return { ok: false, message: "Note not found." };
  const supabase = await createClient();
  const { data: note } = await supabase
    .from("coaching_notes")
    .select("id, org_id, agent_id, author_id, call_id")
    .eq("id", noteId)
    .maybeSingle();
  if (!note) return { ok: false, message: "Note not found." };
  const ctx = await membershipFor(note.org_id);
  if (!ctx || !can(ctx.role, "coaching.manage")) return { ok: false, message: "Note not found." };
  if (note.author_id !== ctx.user.id && !can(ctx.role, "org.manage"))
    return { ok: false, message: "Only the person who wrote a note, or an admin, can delete it." };
  const { error: writeError } = await createAdminClient().from("coaching_notes").delete().eq("id", noteId);
  if (writeError) return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: "coaching.note_deleted",
    actorId: ctx.user.id,
    orgId: note.org_id,
    entityType: "coaching_note",
    entityId: noteId,
  });
  refresh(ctx.org.slug, note.agent_id);
  if (note.call_id) revalidatePath(`/app/${ctx.org.slug}/calls/${note.call_id}`);
  return { ok: true, message: "Note deleted." };
}

// ---------------------------------------------------------------------------
// Focus areas
// ---------------------------------------------------------------------------
const focusSchema = z.object({
  criterionKey: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1, "Name the focus area").max(120),
  targetPct: z.number().int().min(1).max(100),
});

/** The share of the agent's calls in the last 30 days that met the criterion. */
async function currentRate(orgId: string, agentId: string, key: string) {
  const supabase = await createClient();
  const now = Date.now();
  const { data } = await supabase.rpc("analytics_criteria", {
    p_org: orgId,
    p_from: new Date(now - 30 * DAY).toISOString(),
    p_to: new Date(now).toISOString(),
    p_agent: agentId,
  });
  const row = (data ?? []).find((r) => r.criterion_key === key);
  return row
    ? metRate({ key, applicable: Number(row.applicable), met: Number(row.met) })
    : null;
}

export async function addFocusArea(
  agentId: string,
  input: z.input<typeof focusSchema>,
): Promise<Result> {
  const parsed = focusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const ctx = await coachFor(agentId);
  if (!ctx) return { ok: false, message: "You can't coach this agent." };
  const admin = createAdminClient();
  const { count } = await admin
    .from("coaching_focus_areas")
    .select("id", { count: "exact", head: true })
    .eq("agent_id", agentId)
    .eq("status", "active");
  if ((count ?? 0) >= MAX_FOCUS_AREAS)
    return {
      ok: false,
      message: `An agent can work on ${MAX_FOCUS_AREAS} things at once. Close one first.`,
    };
  const { criterionKey, label, targetPct } = parsed.data;
  const baseline = await currentRate(ctx.agent.org_id, agentId, criterionKey);
  const { data, error } = await admin
    .from("coaching_focus_areas")
    .insert({
      org_id: ctx.agent.org_id,
      agent_id: agentId,
      criterion_key: criterionKey,
      label,
      target_pct: targetPct,
      baseline_pct: baseline,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return { ok: false, message: "This agent is already working on that." };
    logger.error("coaching.focus_failed", { err: error.message });
    return { ok: false, message: "Couldn't add the focus area. Try again." };
  }
  await audit({
    action: "coaching.focus_added",
    actorId: ctx.user.id,
    orgId: ctx.agent.org_id,
    entityType: "coaching_focus_area",
    entityId: data.id,
    metadata: { agent_id: agentId, criterion_key: criterionKey, baseline_pct: baseline },
  });
  refresh(ctx.org.slug, agentId);
  return { ok: true, message: `Added "${label}" as a focus area.` };
}

export async function closeFocusArea(
  focusId: string,
  status: "achieved" | "dropped",
): Promise<Result> {
  if (!uuid.safeParse(focusId).success || !["achieved", "dropped"].includes(status))
    return { ok: false, message: "Focus area not found." };
  const supabase = await createClient();
  const { data: focus } = await supabase
    .from("coaching_focus_areas")
    .select("id, agent_id, status")
    .eq("id", focusId)
    .maybeSingle();
  if (!focus) return { ok: false, message: "Focus area not found." };
  const ctx = await coachFor(focus.agent_id);
  if (!ctx) return { ok: false, message: "You can't coach this agent." };
  if (focus.status !== "active") return { ok: false, message: "That focus area is already closed." };
  const { error: writeError } = await createAdminClient()
    .from("coaching_focus_areas")
    .update({ status, closed_at: new Date().toISOString() })
    .eq("id", focusId);
  if (writeError) return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: `coaching.focus_${status}`,
    actorId: ctx.user.id,
    orgId: ctx.agent.org_id,
    entityType: "coaching_focus_area",
    entityId: focusId,
  });
  refresh(ctx.org.slug, focus.agent_id);
  return { ok: true, message: status === "achieved" ? "Marked as achieved." : "Focus area dropped." };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
const sessionSchema = z.object({
  scheduledFor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date")
    .nullish(),
  agenda: z.string().trim().max(2000, "Keep the agenda under 2,000 characters").nullish(),
  focusKeys: z.array(z.string().trim().min(1).max(64)).max(10).default([]),
  callIds: z.array(uuid).max(MAX_SESSION_CALLS, `Pick up to ${MAX_SESSION_CALLS} calls`).default([]),
});

export async function createCoachingSession(
  agentId: string,
  input: z.input<typeof sessionSchema>,
): Promise<Result<{ sessionId: string }>> {
  const parsed = sessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const ctx = await coachFor(agentId);
  if (!ctx) return { ok: false, message: "You can't coach this agent." };
  const { scheduledFor, agenda, focusKeys } = parsed.data;
  const callIds = await agentCalls(agentId, [...new Set(parsed.data.callIds)]);
  const { data, error } = await createAdminClient()
    .from("coaching_sessions")
    .insert({
      org_id: ctx.agent.org_id,
      agent_id: agentId,
      coach_id: ctx.user.id,
      scheduled_for: scheduledFor ?? null,
      agenda: agenda || null,
      focus_keys: [...new Set(focusKeys)],
      call_ids: callIds,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error) {
    logger.error("coaching.session_failed", { err: error.message });
    return { ok: false, message: "Couldn't plan the session. Try again." };
  }
  await audit({
    action: "coaching.session_planned",
    actorId: ctx.user.id,
    orgId: ctx.agent.org_id,
    entityType: "coaching_session",
    entityId: data.id,
    metadata: { agent_id: agentId, calls: callIds.length },
  });
  refresh(ctx.org.slug, agentId);
  return { ok: true, sessionId: data.id, message: "Session planned." };
}

async function sessionFor(sessionId: string) {
  if (!uuid.safeParse(sessionId).success) return null;
  const supabase = await createClient();
  const { data: session } = await supabase
    .from("coaching_sessions")
    .select("id, org_id, agent_id, status, acknowledged_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session) return null;
  const ctx = await agentFor(session.agent_id);
  return ctx ? { session, ...ctx } : null;
}

const finishSchema = z.object({
  outcome: z.string().trim().min(1, "Write down what you agreed").max(2000, "Keep it under 2,000 characters"),
});

export async function completeCoachingSession(
  sessionId: string,
  input: z.input<typeof finishSchema>,
): Promise<Result> {
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const ctx = await sessionFor(sessionId);
  if (!ctx || !can(ctx.role, "coaching.manage")) return { ok: false, message: "Session not found." };
  if (ctx.session.status !== "planned")
    return { ok: false, message: "This session is already closed." };
  const { error: writeError } = await createAdminClient()
    .from("coaching_sessions")
    .update({
      status: "completed",
      outcome: parsed.data.outcome,
      completed_at: new Date().toISOString(),
    })
    .eq("id", sessionId);
  if (writeError) return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: "coaching.session_completed",
    actorId: ctx.user.id,
    orgId: ctx.session.org_id,
    entityType: "coaching_session",
    entityId: sessionId,
  });
  refresh(ctx.org.slug, ctx.session.agent_id);
  revalidatePath(`/app/${ctx.org.slug}/coaching/sessions/${sessionId}`);
  return { ok: true, message: "Session completed. The agent can now read the outcome." };
}

export async function cancelCoachingSession(sessionId: string): Promise<Result> {
  const ctx = await sessionFor(sessionId);
  if (!ctx || !can(ctx.role, "coaching.manage")) return { ok: false, message: "Session not found." };
  if (ctx.session.status !== "planned")
    return { ok: false, message: "Only a planned session can be cancelled." };
  const { error: writeError } = await createAdminClient()
    .from("coaching_sessions")
    .update({ status: "cancelled" })
    .eq("id", sessionId);
  if (writeError) return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: "coaching.session_cancelled",
    actorId: ctx.user.id,
    orgId: ctx.session.org_id,
    entityType: "coaching_session",
    entityId: sessionId,
  });
  refresh(ctx.org.slug, ctx.session.agent_id);
  revalidatePath(`/app/${ctx.org.slug}/coaching/sessions/${sessionId}`);
  return { ok: true, message: "Session cancelled." };
}

/** The agent confirms they have read a completed session's outcome. */
export async function acknowledgeCoachingSession(sessionId: string): Promise<Result> {
  const ctx = await sessionFor(sessionId);
  if (!ctx || ctx.agent.user_id !== ctx.user.id)
    return { ok: false, message: "Only the coached agent can confirm this." };
  if (ctx.session.status !== "completed")
    return { ok: false, message: "You can confirm a session once it is completed." };
  if (ctx.session.acknowledged_at) return { ok: true, message: "Already confirmed." };
  const { error: writeError } = await createAdminClient()
    .from("coaching_sessions")
    .update({ acknowledged_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (writeError) return { ok: false, message: "Could not save. Try again." };
  await audit({
    action: "coaching.session_acknowledged",
    actorId: ctx.user.id,
    orgId: ctx.session.org_id,
    entityType: "coaching_session",
    entityId: sessionId,
  });
  refresh(ctx.org.slug, ctx.session.agent_id);
  revalidatePath(`/app/${ctx.org.slug}/coaching/sessions/${sessionId}`);
  return { ok: true, message: "Thanks, your coach will see you've read it." };
}
