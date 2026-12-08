import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth/session";
import { acceptInvitation } from "@/app/(app)/org-actions";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Join your team", robots: { index: false } };

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ token }, { error }] = await Promise.all([params, searchParams]);
  const user = await getUser();
  const here = `/invite/${encodeURIComponent(token)}`;

  async function accept() {
    "use server";
    const result = await acceptInvitation(token);
    if (result.error || !result.slug) redirect(`${here}?error=${encodeURIComponent(result.error ?? "This invitation can't be used.")}`);
    redirect(`/app/${result.slug}`);
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-6">
      <Logo />
      <h1 className="font-serif text-4xl leading-[1.05]">You&apos;ve been invited to Coops</h1>
      {error && (
        <p role="alert" className="border-alert/30 bg-alert-soft text-alert rounded-md border px-3 py-2 text-sm">
          {error}
        </p>
      )}
      {user ? (
        <>
          <p className="text-muted-foreground">
            You&apos;re signed in as <strong className="text-foreground">{user.email}</strong>. The invitation must match this
            email address.
          </p>
          <form action={accept}>
            <Button type="submit" className="w-full">
              Accept invitation
            </Button>
          </form>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">Log in or create an account with the email address the invitation was sent to.</p>
          <div className="grid gap-3">
            <Button asChild>
              <Link href={`/signup?next=${encodeURIComponent(here)}`}>Create account</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/login?next=${encodeURIComponent(here)}`}>Log in</Link>
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
