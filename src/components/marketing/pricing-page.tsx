import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RateTable } from "@/components/pricing/rate-table";
import { pricingCopy, type IncludedValues } from "@/i18n/pricing";
import { getPricing, type Locale } from "@/lib/marketing/data";
import { formatUsd } from "@/lib/pricing/calculate";
import { MarketingPageShell, ProseHeader } from "./page-shell";
import { PricingCalculator } from "./pricing-calculator";
import { WRAP } from "./primitives";

export function pricingMetadata(locale: Locale): Metadata {
  const c = pricingCopy[locale];
  const url = locale === "sw" ? "/sw/pricing" : "/pricing";
  return {
    title: c.meta.title,
    description: c.meta.description,
    alternates: {
      canonical: url,
      languages: { en: "/pricing", sw: "/sw/pricing" },
    },
    openGraph: { title: c.meta.title, description: c.meta.description, url },
  };
}

export async function PricingPage({ locale }: { locale: Locale }) {
  const c = pricingCopy[locale];
  const data = await getPricing();
  const shell = (children: React.ReactNode) => (
    <MarketingPageShell
      locale={locale}
      page="pricing"
      alternatePath={{ en: "/pricing", sw: "/sw/pricing" }}
    >
      <ProseHeader eyebrow={c.eyebrow} title={c.title} lead={c.lead} />
      {children}
    </MarketingPageShell>
  );
  if (!data || data.settings.isDraft) {
    return shell(
      <div className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
        <p className="border-t pt-8">{c.unavailable}</p>
        <Button asChild className="mt-6">
          <Link href="/contact-sales">{c.cta.secondary}</Link>
        </Button>
      </div>,
    );
  }

  const { settings, tiers } = data;
  const v: IncludedValues = {
    freeCalls: settings.freePilotCalls,
    minimum: formatUsd(settings.monthlyMinimumUsd),
    setupFee: formatUsd(settings.setupFeeUsd),
    annualPct: settings.annualDiscountPct,
    rescorePct: settings.rescoreRatePct,
    retentionDays: settings.audioRetentionDays,
    maxMinutes: settings.maxCallMinutes,
    enterpriseFrom: settings.enterpriseFromCalls.toLocaleString("en-US"),
  };

  return shell(
    <div className={`${WRAP} grid gap-20 pb-24 sm:gap-28`}>
      <PricingCalculator tiers={tiers} settings={settings} locale={locale} />

      <section aria-labelledby="rates" className="grid gap-6">
        <div className="max-w-2xl">
          <h2 id="rates" className="font-serif text-3xl tracking-[-0.03em]">
            {c.table.title}
          </h2>
          <p className="text-muted-foreground mt-3 text-pretty">
            {c.table.lead(settings.annualDiscountPct)}
          </p>
        </div>
        <div className="grid gap-10">
          <div className="grid gap-3">
            <h3 className="text-sm font-medium">{c.table.monthly}</h3>
            <RateTable
              tiers={tiers}
              enterpriseFromCalls={settings.enterpriseFromCalls}
            />
          </div>
          <div className="grid gap-3">
            <h3 className="text-sm font-medium">{c.table.annual}</h3>
            <RateTable
              tiers={tiers}
              enterpriseFromCalls={settings.enterpriseFromCalls}
              discountPct={settings.annualDiscountPct}
            />
          </div>
        </div>
      </section>

      <div className="grid gap-16 lg:grid-cols-2">
        <section aria-labelledby="included">
          <h2 id="included" className="font-serif text-3xl tracking-[-0.03em]">
            {c.included.title}
          </h2>
          <ul className="mt-6 grid gap-3">
            {c.included.items(v).map((item) => (
              <li key={item} className="flex gap-3 text-pretty">
                <Check className="text-pass mt-1 size-4 shrink-0" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="faq">
          <h2 id="faq" className="font-serif text-3xl tracking-[-0.03em]">
            {c.faq.title}
          </h2>
          <div className="mt-6 divide-y border-y">
            {c.faq.items.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-4">
                    {f.q}
                    <span
                      aria-hidden
                      className="text-muted-foreground transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="text-muted-foreground mt-3 text-pretty">
                  {f.a(v)}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>

      <section className="bg-surface grid gap-6 rounded-2xl border px-6 py-12 text-center sm:px-12">
        <h2 className="font-serif text-3xl tracking-[-0.03em] text-balance">
          {c.cta.title}
        </h2>
        <p className="text-muted-foreground mx-auto max-w-xl text-pretty">
          {c.cta.body}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-11 px-5">
            <Link href="/signup">{c.cta.primary}</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-11 px-5">
            <Link href="/contact-sales">{c.cta.secondary}</Link>
          </Button>
        </div>
      </section>
    </div>,
  );
}
