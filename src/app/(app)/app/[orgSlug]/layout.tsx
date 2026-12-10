import { getMemberships, getProfile, requireOrg } from "@/lib/auth/session";
import { AppShell } from "@/components/app/app-shell";
import { BillingBanner } from "@/components/app/billing-banner";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const membership = await requireOrg(orgSlug);
  const [memberships, profile] = await Promise.all([getMemberships(), getProfile()]);

  return (
    <AppShell
      current={{ id: membership.organization.id, slug: membership.organization.slug, name: membership.organization.name, role: membership.role }}
      orgs={memberships.map((m) => ({ id: m.organization.id, slug: m.organization.slug, name: m.organization.name, role: m.role }))}
      user={{ name: profile?.full_name ?? null, email: profile?.email ?? "", avatarUrl: profile?.avatar_url ?? null, isSuperAdmin: profile?.is_super_admin ?? false }}
    >
      <BillingBanner orgId={membership.organization.id} slug={membership.organization.slug} role={membership.role} />
      {children}
    </AppShell>
  );
}
