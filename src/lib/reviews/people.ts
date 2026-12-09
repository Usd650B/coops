import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { can, type Permission } from "@/lib/orgs/roles";
import type { OrgRole } from "@/lib/supabase/database.types";

export type Person = { id: string; name: string; role: OrgRole };

/**
 * Members of an organization with a display name (full name, else the email's local part),
 * optionally only those with a permission. Read with the service role: callers must
 * already have checked that the viewer belongs to the organization.
 */
export async function orgPeople(
  orgId: string,
  permission?: Permission,
): Promise<Person[]> {
  const admin = createAdminClient();
  const { data: members } = await admin
    .from("org_members")
    .select("user_id, role")
    .eq("org_id", orgId);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await admin.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return (members ?? [])
    .filter((m) => !permission || can(m.role, permission))
    .map((m) => {
      const p = byId.get(m.user_id);
      return {
        id: m.user_id,
        name: p?.full_name?.trim() || p?.email?.split("@")[0] || "A teammate",
        role: m.role,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
