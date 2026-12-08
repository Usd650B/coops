import { redirect } from "next/navigation";
import { getMemberships, getProfile, requireUser } from "@/lib/auth/session";

/** /app → the user's last organization, or onboarding when they have none. */
export default async function AppIndex({ searchParams }: { searchParams: Promise<{ toast?: string }> }) {
  await requireUser();
  const [memberships, profile, sp] = await Promise.all([getMemberships(), getProfile(), searchParams]);
  if (memberships.length === 0) redirect("/onboarding");
  const last = memberships.find((m) => m.organization.id === profile?.last_org_id) ?? memberships[0]!;
  const org = last.organization;
  const suffix = sp.toast ? `?toast=${encodeURIComponent(sp.toast)}` : "";
  redirect(org.onboarding_step !== "done" && last.role === "owner" ? `/app/${org.slug}/onboarding/${org.onboarding_step}` : `/app/${org.slug}${suffix}`);
}
