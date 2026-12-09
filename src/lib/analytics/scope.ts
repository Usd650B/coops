import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import type { OrgRole } from "@/lib/supabase/database.types";

export type ReportScope = {
  /** Agent the numbers are limited to (null = whole organization). */
  agentId: string | null;
  agentName: string | null;
  /** Agents offered in the filter; empty when the viewer can only see their own calls. */
  agents: { id: string; name: string }[];
  /** The viewer is an agent looking at their own calls. */
  self: boolean;
};

/**
 * Whose calls a report covers. People who can see every call may pick an agent; an agent
 * always sees only their own (RLS enforces this too, this just labels the page honestly).
 */
export async function reportScope(
  orgId: string,
  role: OrgRole,
  userId: string,
  requested: string | undefined,
): Promise<ReportScope> {
  const supabase = await createClient();
  if (!can(role, "calls.view_all")) {
    const { data: me } = await supabase
      .from("agents")
      .select("id, display_name")
      .eq("org_id", orgId)
      .eq("user_id", userId)
      .maybeSingle();
    return {
      agentId: me?.id ?? null,
      agentName: me?.display_name ?? null,
      agents: [],
      self: true,
    };
  }
  const { data } = await supabase
    .from("agents")
    .select("id, display_name")
    .eq("org_id", orgId)
    .eq("archived", false)
    .order("display_name")
    .limit(1000);
  const agents = (data ?? []).map((a) => ({ id: a.id, name: a.display_name }));
  const id = z.string().uuid().safeParse(requested).success ? requested! : null;
  const picked = id ? agents.find((a) => a.id === id) : null;
  return {
    agentId: picked?.id ?? null,
    agentName: picked?.name ?? null,
    agents,
    self: false,
  };
}

/** The pass mark of the organization's default scorecard, for reference lines. */
export async function defaultPassMark(orgId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data: card } = await supabase
    .from("scorecards")
    .select("current_version_id")
    .eq("org_id", orgId)
    .eq("is_default", true)
    .eq("archived", false)
    .maybeSingle();
  if (!card?.current_version_id) return null;
  const { data: v } = await supabase
    .from("scorecard_versions")
    .select("pass_threshold")
    .eq("id", card.current_version_id)
    .maybeSingle();
  return v ? Number(v.pass_threshold) : null;
}
