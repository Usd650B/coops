import { redirect } from "next/navigation";

/** Unknown/legacy onboarding steps (e.g. "done") fall back to the dashboard. */
export default async function OnboardingFallback({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/app/${orgSlug}`);
}
