import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { SettingsHeader } from "@/components/app/settings-panel";
import {
  CompanyDetailsForm,
  PrivacyForm,
  TeamProfileForm,
} from "./org-settings-form";

export const metadata = { title: "General settings" };

export default async function OrganizationSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "org.manage")) notFound();
  return (
    <>
      <SettingsHeader
        title="General"
        description={`Company details, team and data handling for ${org.name}.`}
      />
      <div className="grid gap-8">
        <CompanyDetailsForm
          org={{
            id: org.id,
            name: org.name,
            industry: org.industry,
            country: org.country,
            defaultLocale: org.default_locale,
          }}
        />
        <TeamProfileForm
          org={{
            id: org.id,
            agentCount: org.agent_count,
            qaAnalystCount: org.qa_analyst_count,
            supervisorCount: org.supervisor_count,
            expectedMonthlyCalls: org.expected_monthly_calls,
            callLanguages: org.call_languages ?? [],
            callSource: org.call_source,
            qaCoverage: org.qa_coverage,
            primaryGoal: org.primary_goal,
            contactRole: org.contact_role,
          }}
        />
        <PrivacyForm
          org={{
            id: org.id,
            allowedGoogleDomain: org.allowed_google_domain ?? "",
            retentionDaysAudio: org.retention_days_audio,
            piiRedactionEnabled: org.pii_redaction_enabled,
            dataResidency: org.data_residency,
          }}
        />
      </div>
    </>
  );
}
