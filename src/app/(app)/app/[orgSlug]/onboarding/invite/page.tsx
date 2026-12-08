import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { PageBody } from "@/components/app/page-header";
import { InviteForm } from "@/components/app/invite-form";
import { SkipStep } from "../skip-step";

export default async function OnboardingInvitePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  return (
    <PageBody className="mx-auto grid max-w-xl gap-8 py-12">
      <OnboardingSteps current="invite" />
      <div className="grid gap-2">
        <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
          Invite your <em>QA team</em>
        </h1>
        <p className="text-muted-foreground">
          Invitations expire after 7 days. You can change roles any time in Settings → Members.
        </p>
      </div>
      {can(role, "members.manage") ? (
        <InviteForm orgId={org.id} />
      ) : (
        <p className="text-muted-foreground text-sm">Only owners and admins can invite people.</p>
      )}
      <SkipStep orgId={org.id} step="scorecard" next={`/app/${org.slug}/onboarding/scorecard`} label="Continue" />
    </PageBody>
  );
}
