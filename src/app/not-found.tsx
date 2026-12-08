import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 px-6 text-center">
      <p className="text-muted-foreground font-mono text-sm">404</p>
      <h1 className="font-serif text-4xl">We couldn&apos;t find that page</h1>
      <p className="text-muted-foreground">It may have moved, or you may not have access to it.</p>
      <Button asChild className="mx-auto w-fit">
        <Link href="/app">Go to your dashboard</Link>
      </Button>
    </main>
  );
}
