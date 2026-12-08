import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { NAV_SECTIONS } from "@/components/app/nav";

/** Placeholder for app sections that land in later build phases. */
export default async function UpcomingSection({ params }: { params: Promise<{ orgSlug: string; section: string[] }> }) {
  const { orgSlug, section } = await params;
  await requireOrg(orgSlug);
  const path = `/app/${orgSlug}/${section.join("/")}`;
  const item = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.href(orgSlug) === path);
  if (!item) notFound();
  return (
    <>
      <PageHeader title={item.label} />
      <PageBody>
        <EmptyState
          icon={Construction}
          title={`${item.label} is on the way`}
          description={`This area is scheduled for build phase ${item.phase}. Everything you set up now carries over.`}
        />
      </PageBody>
    </>
  );
}
