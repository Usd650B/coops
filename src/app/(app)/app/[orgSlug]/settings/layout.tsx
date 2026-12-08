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
      <PageHeader title="Settings" description={org.name} />
      <div className="grid gap-8 px-6 py-8 lg:grid-cols-[200px_1fr] lg:px-10">
        <SettingsNav slug={org.slug} role={role} />
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
