import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OrgSettingsForm } from "./org-settings-form";

export default async function OrganizationSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "org.manage")) notFound();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Organization</CardTitle>
        <CardDescription>Security and data handling for {org.name}.</CardDescription>
      </CardHeader>
      <CardContent>
        <OrgSettingsForm
          org={{
            id: org.id,
            name: org.name,
            allowedGoogleDomain: org.allowed_google_domain ?? "",
            retentionDaysAudio: org.retention_days_audio,
            piiRedactionEnabled: org.pii_redaction_enabled,
            dataResidency: org.data_residency,
            defaultLocale: org.default_locale,
          }}
        />
      </CardContent>
    </Card>
  );
}
