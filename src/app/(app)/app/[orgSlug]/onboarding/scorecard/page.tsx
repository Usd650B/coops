import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { PageBody } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { SkipStep } from "../skip-step";

/** Points new organizations to the scorecard builder; the step can be skipped. */
export default async function OnboardingScorecardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org } = await requireOrg(orgSlug);
  const supabase = await createClient();
  const { count } = await supabase
    .from("scorecards")
    .select("id", { count: "exact", head: true })
    .eq("org_id", org.id)
    .eq("archived", false);
  return (
    <PageBody className="mx-auto grid max-w-xl gap-8 py-12">
      <OnboardingSteps current="scorecard" />
      <div className="grid gap-2">
        <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
          Set up the scorecard <em>you grade by</em>
        </h1>
        <p className="text-muted-foreground">
          Start from the general customer-service template and adapt it, or
          write your own sections and criteria. Every audited call is graded
          against your default scorecard, with the evidence for each score.
        </p>
      </div>
      <div className="bg-card flex items-center gap-4 rounded-xl border p-5">
        <ClipboardList className="text-brand-ink size-6 shrink-0" />
        <p className="flex-1 text-sm">
          {count
            ? `You have ${count} scorecard${count === 1 ? "" : "s"}. You can keep editing it any time.`
            : "No scorecard yet. Calls are transcribed but not graded until you add one."}
        </p>
        <Button asChild variant={count ? "outline" : "default"}>
          <Link href={`/app/${org.slug}/settings/scorecards`}>
            {count ? "Open scorecards" : "Set up scorecard"}
          </Link>
        </Button>
      </div>
      <SkipStep
        orgId={org.id}
        step="calls"
        next={`/app/${org.slug}/onboarding/calls`}
      />
    </PageBody>
  );
}
