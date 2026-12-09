import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MarketingDict } from "@/i18n/marketing";
import { HeroMock } from "./hero-mock";

export function Hero({ dict }: { dict: MarketingDict }) {
  const h = dict.hero;
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-40 h-[640px] opacity-60 dark:opacity-40"
        style={{ background: "radial-gradient(50% 50% at 75% 35%, color-mix(in oklab, var(--accent-brand) 22%, transparent), transparent 70%)" }}
      />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pt-10 pb-20 sm:px-8 sm:pt-16 lg:grid-cols-12 lg:gap-8 lg:pb-28">
        <div className="lg:col-span-6">
          <p className="text-muted-foreground mb-6 font-mono text-xs tracking-[0.18em] uppercase">{h.eyebrow}</p>
          <h1 id="hero-title" className="font-serif text-[length:var(--text-display)] leading-[1.02] tracking-[-0.02em] text-balance">
            {h.titleA} <em className="text-brand">{h.titleEm}</em> {h.titleB}
          </h1>
          <p className="text-muted-foreground prose-measure mt-6 text-[length:var(--text-lead)] text-pretty">{h.sub}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 px-6 text-base">
              <Link href="/signup">
                {h.primary} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
              <Link href="/demo">{h.secondary}</Link>
            </Button>
          </div>
          <p className="text-muted-foreground mt-4 text-sm">{h.note}</p>
        </div>
        <div className="lg:col-span-6">
          <HeroMock dict={dict.mock} />
        </div>
      </div>
    </section>
  );
}
