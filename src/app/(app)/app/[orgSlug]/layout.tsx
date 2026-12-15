import { Suspense } from "react";
import { cookies } from "next/headers";
import { getMemberships, getProfile, requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/app/app-shell";
import { SIDEBAR_COOKIE } from "@/components/app/shell-prefs";
import { BillingBanner } from "@/components/app/billing-banner";
import { isPeriodKey, PERIOD_COOKIE } from "@/lib/analytics/period";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const membership = await requireOrg(orgSlug);
  const org = membership.organization;
  const supabase = await createClient();
  const [memberships, profile, jar, alerts] = await Promise.all([
    getMemberships(),
    getProfile(),
    cookies(),
    supabase
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("status", "open"),
  ]);
  const savedPeriod = jar.get(PERIOD_COOKIE)?.value;

  return (
    <AppShell
      current={{
        id: org.id,
        slug: org.slug,
        name: org.name,
        role: membership.role,
      }}
      orgs={memberships.map((m) => ({
        id: m.organization.id,
        slug: m.organization.slug,
        name: m.organization.name,
        role: m.role,
      }))}
      user={{
        name: profile?.full_name ?? null,
        email: profile?.email ?? "",
        avatarUrl: profile?.avatar_url ?? null,
        isSuperAdmin: profile?.is_super_admin ?? false,
      }}
      collapsed={jar.get(SIDEBAR_COOKIE)?.value === "collapsed"}
      savedPeriod={isPeriodKey(savedPeriod) ? savedPeriod : "30d"}
      openAlerts={alerts.count ?? 0}
    >
      {/* Streams in on its own, so its queries never hold up the page. */}
      <Suspense fallback={null}>
        <BillingBanner orgId={org.id} slug={org.slug} role={membership.role} />
      </Suspense>
      {children}
    </AppShell>
  );
}
