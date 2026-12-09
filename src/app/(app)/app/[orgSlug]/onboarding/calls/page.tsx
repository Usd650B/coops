import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { PageBody } from "@/components/app/page-header";
import { CallUploader } from "@/components/app/call-uploader";
import { SkipStep } from "../skip-step";

export default async function OnboardingCallsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.upload")) notFound();
  return (
    <PageBody className="mx-auto grid max-w-2xl gap-8 py-12">
      <OnboardingSteps current="calls" />
      <div className="grid gap-2">
        <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
          Upload your <em>first calls</em>
        </h1>
        <p className="text-muted-foreground">
          Single files, folders or ZIP batches. Your first 50 scored calls are
          free, and failed files are never billed.
        </p>
      </div>
      <CallUploader orgId={org.id} orgSlug={org.slug} compact />
      <SkipStep
        orgId={org.id}
        step="done"
        next={`/app/${org.slug}/calls`}
        label="Finish setup"
      />
    </PageBody>
  );
}
