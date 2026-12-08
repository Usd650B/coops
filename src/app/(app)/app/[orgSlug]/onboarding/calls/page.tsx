import { UploadCloud } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { EmptyState, PageBody } from "@/components/app/page-header";
import { SkipStep } from "../skip-step";

/** Call upload lands in Phase 3. */
export default async function OnboardingCallsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org } = await requireOrg(orgSlug);
  return (
    <PageBody className="mx-auto grid max-w-xl gap-8 py-12">
      <OnboardingSteps current="calls" />
      <div className="grid gap-2">
        <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
          Upload your <em>first calls</em>
        </h1>
        <p className="text-muted-foreground">
          Single files, folders or ZIP batches. Your first 50 scored calls are free, and failed files are never billed.
        </p>
      </div>
      <EmptyState
        icon={UploadCloud}
        title="Call upload is coming next"
        description="This step is being built. Finish setup now and upload from the Calls page once it's ready."
      />
      <SkipStep orgId={org.id} step="done" next={`/app/${org.slug}`} label="Finish setup" />
    </PageBody>
  );
}
