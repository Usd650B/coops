import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { OrgRole, OrganizationRow } from "@/lib/supabase/database.types";

/** The authenticated user (verified with Supabase Auth, not just the cookie). */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export const getProfile = cache(async () => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  return data;
});

export type Membership = { role: OrgRole; organization: OrganizationRow };

export const getMemberships = cache(async (): Promise<Membership[]> => {
  const user = await getUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("org_members")
    .select("role, organization:organizations(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return (data as unknown as Array<{ role: OrgRole; organization: OrganizationRow | null }>)
    .filter((m): m is Membership => m.organization !== null);
});

/** Resolve an org by slug for the current user, or 404 (never reveal other tenants exist). */
export const requireOrg = cache(async (slug: string) => {
  await requireUser();
  const memberships = await getMemberships();
  const membership = memberships.find((m) => m.organization.slug === slug);
  if (!membership) notFound();
  return membership;
});
