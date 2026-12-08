import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { AuthVisual } from "@/components/auth/auth-visual";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main className="flex flex-col px-6 py-8 sm:px-10 lg:px-16">
        <Link href="/" className="w-fit rounded-md" aria-label="Coops home">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-muted-foreground text-xs">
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
      </main>
      <aside className="bg-ink text-paper relative hidden overflow-hidden lg:block" aria-hidden="true">
        <AuthVisual />
      </aside>
    </div>
  );
}
