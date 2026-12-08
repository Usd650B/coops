import { FileSpreadsheet } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { EmptyState, PageBody } from "@/components/app/page-header";
import { SkipStep } from "../skip-step";

/** Scorecard import lands in Phase 4; this step explains it and lets the user continue. */
export default async function OnboardingScorecardPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org } = await requireOrg(orgSlug);
  return (
    <PageBody className="mx-auto grid max-w-xl gap-8 py-12">
      <OnboardingSteps current="scorecard" />
      <div className="grid gap-2">
        <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
          Bring the scorecard you <em>already use</em>
        </h1>
        <p className="text-muted-foreground">
          Upload it as Excel, Word or PDF. Coops reads sections, criteria, weights and auto-zero rules, then lets you confirm
          every line before anything is graded.
        </p>
      </div>
      <EmptyState
        icon={FileSpreadsheet}
        title="Scorecard import is coming next"
        description="This step is being built. You can continue and add your scorecard from Settings → Scorecards once it's ready."
      />
      <SkipStep orgId={org.id} step="calls" next={`/app/${org.slug}/onboarding/calls`} />
    </PageBody>
  );
}
