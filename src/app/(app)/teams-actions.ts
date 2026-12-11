"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";

/**
 * Departments, teams and which team each agent is in. Departments and teams have no client
 * write access: writes use the service role after the same permission check as agents.
 */

type Result = { ok: true; message?: string } | { ok: false; message: string };
const DENIED = {
  ok: false,
  message: "You don't have permission to manage teams.",
} as const;

const MAX_DEPARTMENTS = 100;
const MAX_TEAMS = 300;
const MAX_TEAM_AGENTS = 300;

const uuid = z.string().uuid();

async function guard(orgId: string) {
  if (!uuid.safeParse(orgId).success) return null;
  const user = await requireUser();
  const m = (await getMemberships()).find((x) => x.organization.id === orgId);
  if (!m || !can(m.role, "agents.manage")) return null;
  return { user, org: m.organization };
}

/** Team and department names show on calls, scorecards and reports across the organization. */
function refresh(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
}

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .max(80, "Keep the name under 80 characters");

function firstIssue(error: z.ZodError, fallback: string) {
  return error.issues[0]?.message ?? fallback;
}

/** Creates a department, or renames one when departmentId is given. */
export async function saveDepartment(
  orgId: string,
  departmentId: string | null,
  name: string,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  const parsed = nameSchema.safeParse(name);
  if (!parsed.success)
    return { ok: false, message: firstIssue(parsed.error, "Enter a name") };
  if (departmentId && !uuid.safeParse(departmentId).success)
    return { ok: false, message: "Department not found." };
  const admin = createAdminClient();
  if (!departmentId) {
    const { count } = await admin
      .from("departments")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId);
    if ((count ?? 0) >= MAX_DEPARTMENTS)
      return {
        ok: false,
        message: `An organization can have up to ${MAX_DEPARTMENTS} departments.`,
      };
  }
  const { data, error } = departmentId
    ? await admin
        .from("departments")
        .update({ name: parsed.data })
        .eq("id", departmentId)
        .eq("org_id", orgId)
        .select("id")
        .maybeSingle()
    : await admin
        .from("departments")
        .insert({ org_id: orgId, name: parsed.data })
        .select("id")
        .single();
  if (error?.code === "23505")
    return {
      ok: false,
      message: `There's already a department called ${parsed.data}.`,
    };
  if (error || !data)
    return { ok: false, message: "Couldn't save the department. Try again." };
  await audit({
    action: departmentId ? "department.renamed" : "department.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "department",
    entityId: data.id,
    metadata: { name: parsed.data },
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: departmentId ? "Department renamed." : `${parsed.data} added.`,
  };
}

/**
 * Deletes a department; its teams stay, without a department. Refused while a scorecard in use
 * is limited to it, because removing it would widen that scorecard to every department.
 */
export async function deleteDepartment(
  orgId: string,
  departmentId: string,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!uuid.safeParse(departmentId).success)
    return { ok: false, message: "Department not found." };
  const admin = createAdminClient();
  const { data: dept } = await admin
    .from("departments")
    .select("id, name")
    .eq("id", departmentId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!dept) return { ok: false, message: "Department not found." };
  const { data: cards } = await admin
    .from("scorecards")
    .select("name")
    .eq("org_id", orgId)
    .eq("archived", false)
    .contains("department_ids", [departmentId]);
  if (cards?.length) {
    const names = cards.map((c) => c.name).join(", ");
    return {
      ok: false,
      message:
        cards.length === 1
          ? `The scorecard ${names} is limited to this department. Change where it applies first.`
          : `These scorecards are limited to this department: ${names}. Change where they apply first.`,
    };
  }
  const { error } = await admin
    .from("departments")
    .delete()
    .eq("id", departmentId)
    .eq("org_id", orgId);
  if (error)
    return { ok: false, message: "Couldn't delete the department. Try again." };
  await audit({
    action: "department.deleted",
    actorId: ctx.user.id,
    orgId,
    entityType: "department",
    entityId: departmentId,
    metadata: { name: dept.name },
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: `${dept.name} deleted. Its teams are kept without a department.`,
  };
}

const teamSchema = z.object({
  name: nameSchema,
  departmentId: uuid.nullable(),
  leaderName: z
    .string()
    .trim()
    .max(120, "Keep the name under 120 characters")
    .transform((v) => (v === "" ? null : v)),
});
export type TeamInput = z.input<typeof teamSchema>;

/** Creates a team, or updates one when teamId is given. */
export async function saveTeam(
  orgId: string,
  teamId: string | null,
  input: TeamInput,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  const parsed = teamSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: firstIssue(parsed.error, "Check the team") };
  if (teamId && !uuid.safeParse(teamId).success)
    return { ok: false, message: "Team not found." };
  const d = parsed.data;
  const admin = createAdminClient();
  if (d.departmentId) {
    const { data: dept } = await admin
      .from("departments")
      .select("id")
      .eq("id", d.departmentId)
      .eq("org_id", orgId)
      .maybeSingle();
    if (!dept)
      return { ok: false, message: "That department no longer exists." };
  }
  if (!teamId) {
    const { count } = await admin
      .from("teams")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgId);
    if ((count ?? 0) >= MAX_TEAMS)
      return {
        ok: false,
        message: `An organization can have up to ${MAX_TEAMS} teams.`,
      };
  }
  const row = {
    name: d.name,
    department_id: d.departmentId,
    leader_name: d.leaderName,
  };
  const { data, error } = teamId
    ? await admin
        .from("teams")
        .update(row)
        .eq("id", teamId)
        .eq("org_id", orgId)
        .select("id")
        .maybeSingle()
    : await admin
        .from("teams")
        .insert({ org_id: orgId, ...row })
        .select("id")
        .single();
  if (error?.code === "23505")
    return { ok: false, message: `There's already a team called ${d.name}.` };
  if (error || !data)
    return { ok: false, message: "Couldn't save the team. Try again." };
  await audit({
    action: teamId ? "team.updated" : "team.created",
    actorId: ctx.user.id,
    orgId,
    entityType: "team",
    entityId: data.id,
    metadata: row,
  });
  refresh(ctx.org.slug);
  return { ok: true, message: teamId ? "Team saved." : `${d.name} added.` };
}

/** Deletes a team. Its agents stay, without a team; their calls are kept. */
export async function deleteTeam(
  orgId: string,
  teamId: string,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (!uuid.safeParse(teamId).success)
    return { ok: false, message: "Team not found." };
  const admin = createAdminClient();
  const { data: team } = await admin
    .from("teams")
    .select("id, name")
    .eq("id", teamId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (!team) return { ok: false, message: "Team not found." };
  const { error } = await admin
    .from("teams")
    .delete()
    .eq("id", teamId)
    .eq("org_id", orgId);
  if (error)
    return { ok: false, message: "Couldn't delete the team. Try again." };
  await audit({
    action: "team.deleted",
    actorId: ctx.user.id,
    orgId,
    entityType: "team",
    entityId: teamId,
    metadata: { name: team.name },
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: `${team.name} deleted. Its agents are kept without a team.`,
  };
}

/**
 * Sets exactly which agents are in a team: the ones listed join it (leaving any other team),
 * and anyone else in it leaves.
 */
export async function setTeamAgents(
  orgId: string,
  teamId: string,
  agentIds: string[],
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  const ids = z
    .array(uuid)
    .max(MAX_TEAM_AGENTS)
    .safeParse([...new Set(agentIds)]);
  if (!uuid.safeParse(teamId).success || !ids.success)
    return { ok: false, message: "Check the agents and try again." };
  const admin = createAdminClient();
  const [{ data: team }, { data: current }, { data: valid }] =
    await Promise.all([
      admin
        .from("teams")
        .select("id, name")
        .eq("id", teamId)
        .eq("org_id", orgId)
        .maybeSingle(),
      admin
        .from("agents")
        .select("id")
        .eq("org_id", orgId)
        .eq("team_id", teamId),
      ids.data.length
        ? admin
            .from("agents")
            .select("id")
            .eq("org_id", orgId)
            .in("id", ids.data)
        : Promise.resolve({ data: [] as { id: string }[] }),
    ]);
  if (!team) return { ok: false, message: "Team not found." };
  const wanted = new Set((valid ?? []).map((a) => a.id));
  const before = new Set((current ?? []).map((a) => a.id));
  const joining = [...wanted].filter((id) => !before.has(id));
  const leaving = [...before].filter((id) => !wanted.has(id));
  if (joining.length) {
    const { error } = await admin
      .from("agents")
      .update({ team_id: teamId })
      .eq("org_id", orgId)
      .in("id", joining);
    if (error)
      return { ok: false, message: "Couldn't update the team. Try again." };
  }
  if (leaving.length) {
    const { error } = await admin
      .from("agents")
      .update({ team_id: null })
      .eq("org_id", orgId)
      .eq("team_id", teamId)
      .in("id", leaving);
    if (error)
      return { ok: false, message: "Couldn't update the team. Try again." };
  }
  if (joining.length || leaving.length)
    await audit({
      action: "team.agents_changed",
      actorId: ctx.user.id,
      orgId,
      entityType: "team",
      entityId: teamId,
      metadata: { joined: joining.length, left: leaving.length },
    });
  refresh(ctx.org.slug);
  const parts = [
    joining.length && `${joining.length} joined`,
    leaving.length && `${leaving.length} left`,
  ].filter(Boolean);
  return {
    ok: true,
    message: parts.length
      ? `${team.name}: ${parts.join(", ")}.`
      : "No changes.",
  };
}

/** Moves one agent to a team, or out of any team with null. */
export async function setAgentTeam(
  orgId: string,
  agentId: string,
  teamId: string | null,
): Promise<Result> {
  const ctx = await guard(orgId);
  if (!ctx) return DENIED;
  if (
    !uuid.safeParse(agentId).success ||
    (teamId && !uuid.safeParse(teamId).success)
  )
    return { ok: false, message: "Agent or team not found." };
  const admin = createAdminClient();
  const [{ data: agent }, team] = await Promise.all([
    admin
      .from("agents")
      .select("id, display_name, team_id")
      .eq("id", agentId)
      .eq("org_id", orgId)
      .maybeSingle(),
    teamId
      ? admin
          .from("teams")
          .select("id, name")
          .eq("id", teamId)
          .eq("org_id", orgId)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
  ]);
  if (!agent || (teamId && !team))
    return { ok: false, message: "Agent or team not found." };
  if (agent.team_id === teamId) return { ok: true, message: "No changes." };
  const { error } = await admin
    .from("agents")
    .update({ team_id: teamId })
    .eq("id", agentId)
    .eq("org_id", orgId);
  if (error)
    return { ok: false, message: "Couldn't move the agent. Try again." };
  await audit({
    action: "agent.team_changed",
    actorId: ctx.user.id,
    orgId,
    entityType: "agent",
    entityId: agentId,
    metadata: { from: agent.team_id, to: teamId },
  });
  refresh(ctx.org.slug);
  return {
    ok: true,
    message: team
      ? `${agent.display_name} moved to ${team.name}.`
      : `${agent.display_name} is no longer in a team.`,
  };
}
