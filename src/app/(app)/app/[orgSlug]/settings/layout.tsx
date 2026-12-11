import { requireOrg } from "@/lib/auth/session";
import { PageHeader } from "@/components/app/page-header";
import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  return (
    <>
      <PageHeader
        title="Administration"
        description={`People, phone systems and company settings for ${org.name}.`}
      />
      <div className="grid gap-8 px-4 pt-4 pb-10 sm:px-6 lg:grid-cols-[190px_1fr] lg:px-8">
        <SettingsNav slug={org.slug} role={role} />
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
