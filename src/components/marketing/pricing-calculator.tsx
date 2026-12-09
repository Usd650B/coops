"use client";

import { useId, useMemo, useState } from "react";
import { formatTzs, formatUsd, quote, sliderSteps, type PricingSettings, type PricingTier } from "@/lib/pricing/calculate";
import { t, type MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

export function PricingCalculator({
  tiers,
  settings,
  dict,
}: {
  tiers: PricingTier[];
  settings: PricingSettings;
  dict: MarketingDict["pricing"];
}) {
  const steps = useMemo(() => sliderSteps(settings.calculatorMaxCalls), [settings.calculatorMaxCalls]);
  const [idx, setIdx] = useState(() => Math.max(0, steps.findIndex((s) => s >= 5000)));
  const [annual, setAnnual] = useState(false);
  const sliderId = useId();
  const calls = steps[idx] ?? steps[0]!;
  const q = quote(calls, tiers, settings);
  const price = annual ? q.annualMonthlyUsd : q.monthlyUsd;
  const atMax = idx === steps.length - 1;
  const nf = new Intl.NumberFormat("en-US");

  return (
    <div className="bg-card rounded-3xl border p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h3 className="text-lg font-medium">{dict.calcTitle}</h3>
        <div role="radiogroup" aria-label="Billing period" className="bg-muted inline-flex rounded-full p-1 text-sm">
          {[false, true].map((isAnnual) => (
            <button
              key={String(isAnnual)}
              type="button"
              role="radio"
              aria-checked={annual === isAnnual}
              onClick={() => setAnnual(isAnnual)}
              className={cn(
                "rounded-full px-3.5 py-1.5 transition-colors",
                annual === isAnnual ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
              )}
            >
              {isAnnual ? dict.annual : dict.monthly}
              {isAnnual && settings.annualDiscountPct > 0 && (
                <span className="text-pass ml-1.5 font-mono text-xs">{t(dict.annualSave, { pct: settings.annualDiscountPct })}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor={sliderId} className="text-muted-foreground text-sm">
            {dict.callsLabel}
          </label>
          <output htmlFor={sliderId} className="font-mono text-2xl font-semibold tabular-nums">
            {nf.format(calls)}
            {atMax ? "+" : ""}
          </output>
        </div>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={steps.length - 1}
          step={1}
          value={idx}
          onChange={(e) => setIdx(Number(e.target.value))}
          aria-valuetext={`${nf.format(calls)} calls`}
          className="range-brand mt-4 w-full cursor-pointer"
          style={{ "--fill": `${(idx / (steps.length - 1)) * 100}%` } as React.CSSProperties}
        />
        <div className="text-muted-foreground mt-1 flex justify-between font-mono text-[11px]">
          <span>{nf.format(steps[0]!)}</span>
          <span>{nf.format(steps[steps.length - 1]!)}+</span>
        </div>
      </div>

      <div className="mt-8 grid gap-6 border-t pt-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <div aria-live="polite">
          <p className="font-serif text-5xl leading-none tabular-nums sm:text-6xl">
            {formatUsd(price)}
            <span className="text-muted-foreground font-sans text-base">{dict.perMonth}</span>
          </p>
          <p className="text-muted-foreground mt-2 font-mono text-sm">{formatTzs(price, settings.usdToTzs)} {dict.perMonth}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:text-right">
          <dt className="text-muted-foreground">{dict.perCall}</dt>
          <dd className="font-mono">{formatUsd(q.pricePerCallUsd, { cents: true })}</dd>
        </dl>
      </div>

      <ul className="text-muted-foreground mt-6 grid gap-1 text-xs">
        {q.minimumApplied && <li>{t(dict.minimumNote, { min: formatUsd(settings.monthlyMinimumUsd) })}</li>}
        {annual && q.annualSavingsUsd > 0 && <li>{t(dict.annualNote, { amount: formatUsd(q.annualSavingsUsd) })}</li>}
        <li>{t(dict.tzsNote, { rate: nf.format(settings.usdToTzs) })}</li>
        {atMax && <li className="text-foreground">{t(dict.highVolume, { calls: nf.format(calls) })}</li>}
      </ul>
    </div>
  );
}
