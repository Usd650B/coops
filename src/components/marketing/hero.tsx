import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MarketingDict } from "@/i18n/marketing";
import { HeroPortrait } from "./hero-portrait";
import { Eyebrow, WRAP } from "./primitives";
import { cn } from "@/lib/utils";

export function Hero({ dict }: { dict: MarketingDict }) {
  const h = dict.hero;
  return (
    <section
      id="overview"
      aria-labelledby="hero-title"
      className="relative scroll-mt-14 overflow-hidden"
    >
      {/* Backdrop: a soft colour mesh over a fine grid, fading into the page */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(11,15,26,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(11,15,26,0.05)_1px,transparent_1px)] [mask-image:radial-gradient(75%_65%_at_65%_35%,black,transparent)] bg-[size:56px_56px] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.05)_1px,transparent_1px)]" />
        <div className="absolute -top-40 right-[-10%] size-[640px] rounded-full bg-[#d8f679] opacity-45 blur-[120px] dark:opacity-15" />
        <div className="absolute top-[22%] right-[22%] size-[460px] rounded-full bg-[#b9dcff] opacity-50 blur-[120px] dark:opacity-15" />
        <div className="absolute -bottom-32 left-[8%] size-[420px] rounded-full bg-[#c4f1e1] opacity-45 blur-[120px] dark:opacity-10" />
        <div className="from-background absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t to-transparent" />
      </div>
      <div
        className={cn(
          WRAP,
          "relative grid items-center gap-12 pt-10 pb-20 sm:pt-16 lg:grid-cols-12 lg:gap-10 lg:pb-28 2xl:gap-16",
        )}
      >
        <div className="lg:col-span-6">
          <Eyebrow className="mb-6">{h.eyebrow}</Eyebrow>
          <h1
            id="hero-title"
            className="font-serif text-[length:var(--text-display)] leading-[1.02] tracking-[-0.02em] text-balance"
          >
            {h.titleA}{" "}
            <em className="dark:text-brand-ink box-decoration-clone bg-[linear-gradient(transparent_58%,var(--accent-brand)_58%,var(--accent-brand)_90%,transparent_90%)] px-[0.06em] dark:bg-none">
              {h.titleEm}
            </em>{" "}
            {h.titleB}
          </h1>
          <p className="text-muted-foreground prose-measure mt-6 text-[length:var(--text-lead)] text-pretty">
            {h.sub}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 px-6 text-base">
              <Link href="/signup">
                {h.primary} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 px-6 text-base"
            >
              <Link href="/contact-sales">{h.secondary}</Link>
            </Button>
          </div>
          <p className="text-muted-foreground mt-4 text-sm">{h.note}</p>
        </div>
        <div className="lg:col-span-6">
          <HeroPortrait />
        </div>
      </div>
    </section>
  );
}
