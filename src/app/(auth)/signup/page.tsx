import type { Metadata } from "next";
import Link from "next/link";
import { GoogleButton } from "@/components/auth/google-button";
import { Divider } from "@/components/auth/form-bits";
import { safeNext } from "@/lib/validation/auth";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Start free", robots: { index: false } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next ? safeNext(sp.next, "/onboarding") : "/onboarding";
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="font-serif text-4xl leading-[1.05]">
          Score your first <em>50 calls</em> free
        </h1>
        <p className="text-muted-foreground">No card needed. Set up takes about ten minutes.</p>
      </div>
      <GoogleButton next={next} />
      <Divider />
      <SignupForm next={next} />
      <p className="text-muted-foreground text-center text-sm">
        Already have an account?{" "}
        <Link href="/login" className="text-foreground font-medium underline-offset-4 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
