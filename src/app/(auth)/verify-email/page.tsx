import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { ResendForm } from "./resend-form";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <div className="grid gap-6">
      <span className="bg-accent text-accent-foreground grid size-12 place-items-center rounded-full">
        <MailCheck className="size-6" aria-hidden="true" />
      </span>
      <div className="grid gap-2">
        <h1 className="font-serif text-4xl leading-[1.05]">Check your inbox</h1>
        <p className="text-muted-foreground">
          We sent a verification link to {email ? <strong className="text-foreground">{email}</strong> : "your email"}.
          Open it on this device to finish setting up Coops.
        </p>
      </div>
      <ResendForm email={email} />
      <Link href="/login" className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline">
        Back to log in
      </Link>
    </div>
  );
}
