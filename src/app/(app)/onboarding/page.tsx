import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getMemberships, getProfile, requireUser } from "@/lib/auth/session";
import { Logo } from "@/components/brand/logo";
import { OnboardingSteps } from "@/components/app/onboarding-steps";
import { CreateOrgForm } from "./create-org-form";

export const metadata: Metadata = { title: "Set up your organization" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  await requireUser();
  const [{ new: isNew }, memberships, profile] = await Promise.all([searchParams, getMemberships(), getProfile()]);
  if (memberships.length > 0 && !isNew) redirect("/app");

  const firstName = profile?.full_name?.split(" ")[0];
  return (
    <div className="min-h-dvh px-6 py-8 sm:px-10">
      <header className="mx-auto flex max-w-3xl items-center justify-between">
        <Logo />
        {memberships.length > 0 && (
          <Link href="/app" className="text-muted-foreground hover:text-foreground text-sm">
            Cancel
          </Link>
        )}
      </header>
      <main className="mx-auto mt-12 grid max-w-xl gap-8">
        <OnboardingSteps current="organization" />
        <div className="grid gap-2">
          <h1 className="font-serif text-[length:var(--text-h2)] leading-[1.08]">
            {firstName ? `Karibu, ${firstName}.` : "Karibu."} Let&apos;s set up your <em>contact center</em>.
          </h1>
          <p className="text-muted-foreground">This helps us tune scoring, vocabulary and pricing to your operation.</p>
        </div>
        <CreateOrgForm />
      </main>
    </div>
  );
}
