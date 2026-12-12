import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { MarketingDict } from "@/i18n/marketing";
import { CallDemo } from "./call-demo";
import { WRAP } from "./primitives";
import { cn } from "@/lib/utils";

/**
 * The opening: what Coops is, in one serif line, and the product itself right under it: a
 * sample call the visitor can switch between transcript, scorecard and coaching card.
 */
export function Hero({ dict }: { dict: MarketingDict }) {
  const h = dict.hero;
  return (
    <section
      id="overview"
      aria-labelledby="hero-title"
      className="relative scroll-mt-16"
    >
      <div
        className={cn(
          WRAP,
          "flex flex-col items-center pt-14 pb-20 text-center sm:pt-20 sm:pb-28",
        )}
      >
        <p className="text-muted-foreground text-sm">{h.eyebrow}</p>
        <h1
          id="hero-title"
          className="mt-5 max-w-[20ch] font-serif text-[clamp(2.75rem,1.4rem+5.4vw,5.5rem)] leading-[1] font-normal tracking-[-0.045em] text-balance"
        >
          {h.titleA} {h.titleEm} {h.titleB}
        </h1>
        <p className="text-muted-foreground mt-6 max-w-[56ch] text-[length:var(--text-lead)] text-pretty">
          {h.sub}
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-11 px-5 text-[0.9375rem]">
            <Link href="/signup">{h.primary}</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-11 px-5 text-[0.9375rem]"
          >
            <Link href="/contact-sales">{h.secondary}</Link>
          </Button>
        </div>
        <p className="text-muted-foreground mt-4 text-sm">{h.note}</p>
        <div className="mt-14 w-full max-w-[1080px] sm:mt-16">
          <CallDemo dict={dict.demo} />
        </div>
      </div>
    </section>
  );
}
