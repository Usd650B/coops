"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminState } from "@/lib/admin/form";
import {
  BAND_COUNT,
  DURATION_BANDS,
  formatUsd,
  quote,
  type PricingSettings,
  type PricingTier,
} from "@/lib/pricing/calculate";
import type { PricingSettingsRow } from "@/lib/supabase/database.types";
import { savePricing } from "../actions";

type TierDraft = { key: number; min: string; rates: string[] };
export type AdminTier = { min_calls: number; band_rates_usd: number[] };

const SETTING_KEYS = [
  "free_pilot_calls",
  "monthly_minimum_usd",
  "annual_discount_pct",
  "setup_fee_usd",
  "rescore_rate_pct",
  "audio_retention_days",
  "max_call_minutes",
  "enterprise_from_calls",
  "usd_to_tzs",
  "calculator_max_calls",
  "invoice_due_days",
  "suspend_after_days",
  "tax_pct",
] as const;
type SettingKey = (typeof SETTING_KEYS)[number];

export function PricingForm({
  settings,
  tiers,
}: {
  settings: PricingSettingsRow;
  tiers: AdminTier[];
}) {
  const [state, action] = useActionState<AdminState, FormData>(
    savePricing,
    undefined,
  );
  const [s, setS] = useState(
    Object.fromEntries(
      SETTING_KEYS.map((k) => [k, String(settings[k])]),
    ) as Record<SettingKey, string>,
  );
  const [taxLabel, setTaxLabel] = useState(settings.tax_label);
  const [rows, setRows] = useState<TierDraft[]>(
    tiers.map((t, i) => ({
      key: i,
      min: String(t.min_calls),
      rates: Array.from({ length: BAND_COUNT }, (_, b) =>
        String(t.band_rates_usd[b] ?? ""),
      ),
    })),
  );

  // Live preview using the same pricing function as the pricing page.
  const preview = useMemo(() => {
    const sorted = rows
      .map((r) => ({ min: Number(r.min), rates: r.rates.map(Number) }))
      .sort((a, b) => a.min - b.min);
    if (
      sorted.some(
        (t) =>
          !Number.isFinite(t.min) || t.rates.some((x) => !Number.isFinite(x)),
      )
    )
      return null;
    const draftTiers: PricingTier[] = sorted.map((t, i) => ({
      minCalls: t.min,
      maxCalls: sorted[i + 1]?.min ?? null,
      bandRatesUsd: t.rates,
    }));
    const settingsObj: PricingSettings = {
      freePilotCalls: Number(s.free_pilot_calls),
      monthlyMinimumUsd: Number(s.monthly_minimum_usd),
      annualDiscountPct: Number(s.annual_discount_pct),
      setupFeeUsd: Number(s.setup_fee_usd),
      rescoreRatePct: Number(s.rescore_rate_pct),
      audioRetentionDays: Number(s.audio_retention_days),
      maxCallMinutes: Number(s.max_call_minutes),
      enterpriseFromCalls: Number(s.enterprise_from_calls),
      usdToTzs: Number(s.usd_to_tzs),
      calculatorMaxCalls: Number(s.calculator_max_calls),
      isDraft: false,
    };
    try {
      return [500, 2000, 8000, 20000, 60000].map((calls) => ({
        calls,
        short: quote(calls, 0, "monthly", draftTiers, settingsObj),
        mid: quote(calls, 1, "monthly", draftTiers, settingsObj),
        annual: quote(calls, 1, "annual", draftTiers, settingsObj),
      }));
    } catch {
      return null; // incomplete tiers while editing (e.g. no tier starting at 0)
    }
  }, [rows, s]);

  const setting = (k: SettingKey, label: string, step = "1") => (
    <Field
      name={k}
      label={label}
      type="number"
      min={0}
      step={step}
      value={s[k]}
      onChange={(e) => setS((p) => ({ ...p, [k]: e.target.value }))}
      required
    />
  );

  const setRate = (key: number, band: number, value: string) =>
    setRows((p) =>
      p.map((x) =>
        x.key === key
          ? { ...x, rates: x.rates.map((r, i) => (i === band ? value : r)) }
          : x,
      ),
    );

  return (
    <form action={action} className="grid gap-6">
      <FormMessage message={state?.message} ok={state?.ok} />
      <Block
        title="Plan basics"
        description="The free trial, the smallest monthly bill, the setup fee and the annual discount."
      >
        <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {setting("free_pilot_calls", "Free trial calls")}
          {setting("monthly_minimum_usd", "Monthly minimum (USD)", "0.01")}
          {setting("setup_fee_usd", "Setup fee, monthly plans (USD)", "0.01")}
          {setting("annual_discount_pct", "Annual discount (%)", "0.1")}
          {setting("rescore_rate_pct", "Re-score rate (% of call rate)", "1")}
        </div>
      </Block>

      <Block
        title="Limits"
        description="What the plan includes, and where custom quotes start."
      >
        <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {setting("audio_retention_days", "Audio kept for (days)")}
          {setting("max_call_minutes", "Longest standard call (min)")}
          {setting(
            "enterprise_from_calls",
            "Custom quote above (calls a month)",
          )}
          {setting("calculator_max_calls", "Calculator max calls")}
          {setting("usd_to_tzs", "USD to TZS rate", "0.01")}
        </div>
      </Block>

      <Block
        title="Invoices"
        description="When invoices are due, when auditing pauses, and tax."
      >
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {setting("invoice_due_days", "Due after (days)")}
          {setting("suspend_after_days", "Pause auditing when overdue (days)")}
          <Field
            name="tax_label"
            label="Tax name"
            value={taxLabel}
            maxLength={20}
            onChange={(e) => setTaxLabel(e.target.value)}
          />
          {setting("tax_pct", "Tax (%), 0 for none", "0.01")}
        </div>
      </Block>

      <Block
        title="Rates per call"
        description="USD per scored call. The month's volume picks the row and each call's length picks the column. Each tier runs from its start to the next tier's start."
      >
        <div className="overflow-x-auto">
          <div className="grid min-w-[44rem] gap-2">
            <div className="text-muted-foreground grid grid-cols-[8rem_repeat(5,1fr)_2.5rem] gap-2 text-xs">
              <span>From (calls a month)</span>
              {DURATION_BANDS.map((b) => (
                <span key={b.label}>{b.label}</span>
              ))}
            </div>
            {rows.map((r, i) => (
              <div
                key={r.key}
                className="grid grid-cols-[8rem_repeat(5,1fr)_2.5rem] gap-2"
              >
                <Input
                  name="tier_min"
                  type="number"
                  min={0}
                  step={1}
                  aria-label={`Tier ${i + 1} starts at`}
                  value={r.min}
                  onChange={(e) =>
                    setRows((p) =>
                      p.map((x) =>
                        x.key === r.key ? { ...x, min: e.target.value } : x,
                      ),
                    )
                  }
                  required
                />
                {r.rates.map((rate, b) => (
                  <Input
                    key={b}
                    name={`tier_rate_${b}`}
                    type="number"
                    min={0.0001}
                    step={0.0001}
                    aria-label={`Tier ${i + 1}, ${DURATION_BANDS[b]!.label} rate`}
                    value={rate}
                    onChange={(e) => setRate(r.key, b, e.target.value)}
                    required
                  />
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove tier ${i + 1}`}
                  disabled={rows.length === 1}
                  onClick={() =>
                    setRows((p) => p.filter((x) => x.key !== r.key))
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() =>
                setRows((p) => [
                  ...p,
                  {
                    key: Date.now(),
                    min: "",
                    rates: Array.from({ length: BAND_COUNT }, () => ""),
                  },
                ])
              }
            >
              <Plus /> Add tier
            </Button>
          </div>
        </div>
      </Block>

      {preview && (
        <Block
          title="Preview"
          description="What a customer would pay a month at these volumes, before tax and setup fee."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Calls a month</th>
                  <th className="py-1.5 pr-4 text-right font-medium">
                    Calls up to 3 min
                  </th>
                  <th className="py-1.5 pr-4 text-right font-medium">
                    Calls of 3–6 min
                  </th>
                  <th className="py-1.5 text-right font-medium">
                    3–6 min, annual
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y border-t tabular-nums">
                {preview.map(({ calls, short, mid, annual }) => (
                  <tr key={calls}>
                    <td className="py-2 pr-4">
                      {calls.toLocaleString("en-US")}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {formatUsd(short.monthlyUsd)}
                      {short.minimumApplied && (
                        <span className="text-muted-foreground">
                          {" "}
                          (minimum)
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {formatUsd(mid.monthlyUsd)}
                      {mid.minimumApplied && (
                        <span className="text-muted-foreground">
                          {" "}
                          (minimum)
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {formatUsd(annual.monthlyUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}

      <div className="bg-background/95 sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <p className="text-muted-foreground mr-auto text-sm">
          Saving updates the pricing page and the next invoices.
        </p>
        <SubmitButton className="w-auto">Save and publish pricing</SubmitButton>
      </div>
    </form>
  );
}

function Block({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card overflow-hidden rounded-xl border">
      <div className="border-b px-6 py-4">
        <h2 className="text-[0.9375rem] font-medium">{title}</h2>
        <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>
      </div>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}
