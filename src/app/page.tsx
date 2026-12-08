import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

/** Temporary home page. The full landing page is Phase 2. */
export default function Home() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-center gap-8 px-6">
      <Logo />
      <h1 className="font-serif text-[length:var(--text-display)] leading-[1.05]">
        Score <em className="text-brand">every</em> call, not two percent of them.
      </h1>
      <p className="text-muted-foreground prose-measure text-[length:var(--text-lead)]">
        Coops grades recorded calls and chats against your own QA scorecard, flags compliance failures with timestamped
        evidence, and turns the results into coaching — in Swahili, English and everything in between.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/signup">Start free — 50 calls</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    </main>
  );
}
