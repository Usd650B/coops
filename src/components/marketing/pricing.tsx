import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PricingData, Locale } from "@/lib/marketing/data";
import type { MarketingDict } from "@/i18n/marketing";
import { formatUsd } from "@/lib/pricing/calculate";
import { cn } from "@/lib/utils";
import { DevPlaceholder, Eyebrow, Lead, Section, SectionTitle } from "./primitives";
import { PricingCalculator } from "./pricing-calculator";

export function Pricing({ pricing, dict, locale }: { pricing: PricingData | null; dict: MarketingDict["pricing"]; locale: Locale }) {
  if (!pricing) return null; // pricing tables unreachable: hide rather than show made-up numbers
  const { plans, settings, tiers } = pricing;
  const lowest = Math.min(...tiers.map((t) => t.pricePerCallUsd));

  return (
    <Section id="pricing" labelledBy="pricing-title" tone="paper">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="pricing-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
      {settings.isDraft && (
        <div className="mt-6">
          <DevPlaceholder label="Dev only">{dict.draftNote}</DevPlaceholder>
        </div>
      )}

      <ul className="mt-12 grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const name = locale === "sw" ? p.name_sw : p.name_en;
          const features = locale === "sw" ? p.features_sw : p.features_en;
          const priceLabel = p.key === "growth" ? `${formatUsd(lowest, { cents: true })}–${formatUsd(Math.max(...tiers.map((t) => t.pricePerCallUsd)), { cents: true })}` : locale === "sw" ? p.price_label_sw : p.price_label_en;
          return (
            <li
              key={p.key}
              className={cn(
                "bg-background relative flex flex-col rounded-3xl border p-6 sm:p-8",
                p.highlighted && "border-brand-ink ring-brand/60 ring-4",
              )}
            >
              {p.highlighted && (
                <span className="bg-brand text-brand-foreground absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-black/10">{dict.popular}</span>
              )}
              <h3 className="text-lg font-medium">{name}</h3>
              <p className="text-muted-foreground mt-1 text-sm">{locale === "sw" ? p.tagline_sw : p.tagline_en}</p>
              <p className="mt-6 font-serif text-4xl">{priceLabel}</p>
              {p.key === "growth" && <p className="text-muted-foreground mt-1 text-sm">{locale === "sw" ? p.price_label_sw : p.price_label_en}</p>}
              <ul className="mt-6 grid flex-1 content-start gap-2.5 text-sm">
                {features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="text-pass mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-8" variant={p.highlighted ? "default" : "outline"} size="lg">
                <Link href={p.cta_href}>{locale === "sw" ? p.cta_label_sw : p.cta_label_en}</Link>
              </Button>
            </li>
          );
        })}
      </ul>

      <div className="mt-6">
        <PricingCalculator tiers={tiers} settings={settings} dict={dict} />
      </div>
    </Section>
  );
}
