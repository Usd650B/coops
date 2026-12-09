import "server-only";
import { notFound } from "next/navigation";
import { getProfile, requireUser } from "@/lib/auth/session";

/**
 * Super-admin gate for /admin. Non-admins get a 404 (don't reveal the area exists).
 * RLS enforces the same rule on every table the admin pages write to.
 */
export async function requireSuperAdmin() {
  const user = await requireUser();
  const profile = await getProfile();
  if (!profile?.is_super_admin) notFound();
  return user;
}
