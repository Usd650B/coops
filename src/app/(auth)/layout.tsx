import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-6 py-8">
      <Link href="/" className="rounded-md" aria-label="Coops home">
        <Logo />
      </Link>
      <main className="flex w-full flex-1 items-center justify-center py-12">
        <div className="w-full max-w-sm">{children}</div>
      </main>
      <p className="text-muted-foreground text-center text-xs">
        By continuing you agree to our{" "}
        <Link className="underline underline-offset-4" href="/legal/terms">
          Terms
        </Link>{" "}
        and{" "}
        <Link className="underline underline-offset-4" href="/legal/privacy">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}
