import type { Metadata } from "next";
import Link from "next/link";
import { GoogleButton } from "@/components/auth/google-button";
import { Divider, FormMessage } from "@/components/auth/form-bits";
import { safeNext } from "@/lib/validation/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

const ERRORS: Record<string, string> = {
  oauth: "Google sign-in didn't complete. Please try again.",
  "link-expired": "That link has expired or was already used. Request a new one.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next ? safeNext(sp.next) : undefined;
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="font-serif text-4xl leading-[1.05]">Welcome back</h1>
        <p className="text-muted-foreground">Log in to review today&apos;s calls.</p>
      </div>
      {sp.error && <FormMessage message={ERRORS[sp.error] ?? "Something went wrong. Please try again."} />}
      <GoogleButton next={next} />
      <Divider />
      <LoginForm next={next} />
      <p className="text-muted-foreground text-center text-sm">
        New to Coops?{" "}
        <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="text-foreground font-medium underline-offset-4 hover:underline">
          Start free — 50 calls
        </Link>
      </p>
    </div>
  );
}
