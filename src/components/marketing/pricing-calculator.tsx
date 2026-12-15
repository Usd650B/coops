"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { pricingCopy } from "@/i18n/pricing";
import type { Locale } from "@/lib/marketing/data";
import {
  DURATION_BANDS,
  formatRate,
  formatUsd,
  quote,
  sliderSteps,
  type BillingChoice,
  type PricingSettings,
  type PricingTier,
} from "@/lib/pricing/calculate";
import { cn } from "@/lib/utils";

/** Monthly volume, typical call length and billing period in; rate and monthly bill out. */
export function PricingCalculator({
  tiers,
  settings,
  locale,
}: {
  tiers: PricingTier[];
  settings: PricingSettings;
  locale: Locale;
}) {
  const copy = pricingCopy[locale].calculator;
  const steps = useMemo(
    () =>
      [
        ...sliderSteps(settings.calculatorMaxCalls),
        settings.enterpriseFromCalls + 1,
      ]
        .filter((v, i, a) => a.indexOf(v) === i)
        .sort((a, b) => a - b),
    [settings.calculatorMaxCalls, settings.enterpriseFromCalls],
  );
  const [step, setStep] = useState(() => Math.max(0, steps.indexOf(2000)));
  const [band, setBand] = useState(1);
  const [billing, setBilling] = useState<BillingChoice>("monthly");
  const calls = steps[step] ?? steps[0] ?? 0;
  const q = quote(calls, band, billing, tiers, settings);
  const sliderId = useId();

  return (
    <div className="bg-card grid gap-8 rounded-2xl border p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr] lg:gap-12">
      <div className="grid content-start gap-7">
        <h2 className="text-lg font-medium">{copy.title}</h2>

        <div className="grid gap-3">
          <div className="flex items-baseline justify-between gap-4">
            <label htmlFor={sliderId} className="text-sm font-medium">
              {copy.volume}
            </label>
            <output
              htmlFor={sliderId}
              className="text-2xl font-semibold tabular-nums"
            >
              {q.enterprise
                ? `${settings.enterpriseFromCalls.toLocaleString("en-US")}+`
                : calls.toLocaleString("en-US")}
            </output>
          </div>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={steps.length - 1}
            step={1}
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
            aria-valuetext={`${calls.toLocaleString("en-US")} ${copy.perMonth}`}
            className="accent-brand h-2 w-full cursor-pointer"
          />
        </div>

        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-medium">{copy.length}</legend>
          <div className="grid grid-cols-5 gap-1 rounded-lg border p-1">
            {DURATION_BANDS.map((b, i) => (
              <label
                key={b.label}
                className={cn(
                  "has-focus-visible:ring-ring cursor-pointer rounded-md px-1 py-2 text-center text-xs font-medium tabular-nums transition-colors has-focus-visible:ring-2 sm:text-sm",
                  band === i
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="band"
                  value={i}
                  checked={band === i}
                  onChange={() => setBand(i)}
                  className="sr-only"
                />
                {b.label}
              </label>
            ))}
          </div>
          <p className="text-muted-foreground text-xs">{copy.lengthHint}</p>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-medium">{copy.billing}</legend>
          <div className="inline-grid grid-cols-2 gap-1 rounded-lg border p-1">
            {(["monthly", "annual"] as const).map((b) => (
              <label
                key={b}
                className={cn(
                  "has-focus-visible:ring-ring cursor-pointer rounded-md px-4 py-2 text-sm font-medium transition-colors has-focus-visible:ring-2",
                  billing === b
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="billing"
                  value={b}
                  checked={billing === b}
                  onChange={() => setBilling(b)}
                  className="sr-only"
                />
                {b === "monthly" ? copy.monthly : copy.annual}
                {b === "annual" && (
                  <span
                    className={cn(
                      "ml-2 text-xs",
                      billing === b ? "opacity-80" : "text-pass",
                    )}
                  >
                    {copy.save(settings.annualDiscountPct)}
                  </span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div
        className="bg-surface grid content-start gap-5 rounded-xl border p-6"
        aria-live="polite"
      >
        {q.enterprise ? (
          <>
            <p className="text-muted-foreground text-sm">
              {copy.enterpriseTitle}
            </p>
            <p className="font-serif text-3xl leading-tight tracking-[-0.02em]">
              {copy.enterpriseBody(
                settings.enterpriseFromCalls.toLocaleString("en-US"),
              )}
            </p>
            <Button asChild size="lg" className="mt-2 h-11 justify-self-start">
              <Link href="/contact-sales">{copy.enterpriseCta}</Link>
            </Button>
          </>
        ) : (
          <>
            <div>
              <p className="text-muted-foreground text-sm">{copy.estimate}</p>
              <p className="mt-1 text-5xl font-semibold tracking-[-0.03em] tabular-nums">
                {formatUsd(q.monthlyUsd)}
              </p>
              {q.minimumApplied && (
                <p className="text-muted-foreground mt-2 text-sm">
                  {copy.minimumNote(formatUsd(settings.monthlyMinimumUsd))}
                </p>
              )}
            </div>
            <dl className="grid gap-2 border-t pt-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{copy.rate}</dt>
                <dd className="tabular-nums">
                  {formatRate(q.rateUsd)} {copy.perCall}
                  {billing === "annual" && (
                    <span className="text-muted-foreground ml-1.5 line-through">
                      {formatRate(q.listRateUsd)}
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{copy.effective}</dt>
                <dd className="tabular-nums">
                  {formatRate(q.effectivePerCallUsd)} {copy.perCall}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{copy.firstMonth}</dt>
                <dd className="tabular-nums">
                  {formatUsd(q.monthlyUsd + q.setupFeeUsd)}
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground text-sm">
              {q.setupFeeUsd > 0
                ? copy.setupFee(formatUsd(q.setupFeeUsd))
                : copy.setupWaived}
            </p>
            <Button asChild size="lg" className="h-11 justify-self-start">
              <Link href="/signup">{copy.start}</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
