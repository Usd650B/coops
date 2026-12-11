import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { ALL_NAV_ITEMS } from "@/components/app/nav";
import { ON_THE_WAY_SEGMENT } from "@/lib/app/hidden";

/**
 * Placeholder for sidebar pages that are not built yet. The middleware also serves it, at the
 * page's own address, for sidebar pages whose earlier version is parked (/on-the-way/<page>).
 */
export default async function UpcomingSection({
  params,
}: {
  params: Promise<{ orgSlug: string; section: string[] }>;
}) {
  const { orgSlug, section } = await params;
  await requireOrg(orgSlug);
  const parts = section[0] === ON_THE_WAY_SEGMENT ? section.slice(1) : section;
  const path = `/app/${orgSlug}/${parts.join("/")}`;
  const item = ALL_NAV_ITEMS.find((i) => i.href(orgSlug) === path);
  if (!item) notFound();
  return (
    <>
      <PageHeader title={item.label} />
      <PageBody>
        <EmptyState
          icon={Construction}
          title={`${item.label} is on the way`}
          description="This page is still being built. Everything you set up elsewhere carries over."
        />
      </PageBody>
    </>
  );
}
