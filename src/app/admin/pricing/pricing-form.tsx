"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminState } from "@/lib/admin/form";
import { formatTzs, formatUsd, quote, type PricingSettings } from "@/lib/pricing/calculate";
import type { PricingSettingsRow } from "@/lib/supabase/database.types";
import { savePricing } from "../actions";

type TierDraft = { key: number; min: string; price: string };

export function PricingForm({ settings, tiers }: { settings: PricingSettingsRow; tiers: { min_calls: number; price_per_call_usd: number }[] }) {
  const [state, action] = useActionState<AdminState, FormData>(savePricing, undefined);
  const [s, setS] = useState({
    free_pilot_calls: String(settings.free_pilot_calls),
    monthly_minimum_usd: String(settings.monthly_minimum_usd),
    annual_discount_pct: String(settings.annual_discount_pct),
    usd_to_tzs: String(settings.usd_to_tzs),
    calculator_max_calls: String(settings.calculator_max_calls),
    invoice_due_days: String(settings.invoice_due_days),
    suspend_after_days: String(settings.suspend_after_days),
    tax_pct: String(settings.tax_pct),
  });
  const [taxLabel, setTaxLabel] = useState(settings.tax_label);
  const [rows, setRows] = useState<TierDraft[]>(tiers.map((t, i) => ({ key: i, min: String(t.min_calls), price: String(t.price_per_call_usd) })));

  // Live preview using the same pricing function as the landing page.
  const preview = useMemo(() => {
    const sorted = [...rows].map((r) => ({ min: Number(r.min), price: Number(r.price) })).sort((a, b) => a.min - b.min);
    if (sorted.some((t) => !Number.isFinite(t.min) || !Number.isFinite(t.price))) return null;
    const tiers = sorted.map((t, i) => ({ minCalls: t.min, maxCalls: sorted[i + 1]?.min ?? null, pricePerCallUsd: t.price }));
    const settingsObj: PricingSettings = {
      freePilotCalls: Number(s.free_pilot_calls),
      monthlyMinimumUsd: Number(s.monthly_minimum_usd),
      annualDiscountPct: Number(s.annual_discount_pct),
      usdToTzs: Number(s.usd_to_tzs),
      calculatorMaxCalls: Number(s.calculator_max_calls),
      isDraft: false,
    };
    try {
      return [500, 2000, 5000, 20000, 100000].map((calls) => ({ calls, q: quote(calls, tiers, settingsObj), rate: settingsObj.usdToTzs }));
    } catch {
      return null; // incomplete tiers while editing (e.g. no tier starting at 0)
    }
  }, [rows, s]);

  const setting = (k: keyof typeof s, label: string, step = "1") => (
    <Field name={k} label={label} type="number" min={0} step={step} value={s[k]} onChange={(e) => setS((p) => ({ ...p, [k]: e.target.value }))} required />
  );

  return (
    <form action={action} className="grid gap-6">
      <FormMessage message={state?.message} ok={state?.ok} />
      <Block title="Plan basics" description="The free pilot, the smallest monthly bill and the annual discount.">
        <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {setting("free_pilot_calls", "Free pilot calls")}
          {setting("monthly_minimum_usd", "Monthly minimum (USD)", "0.01")}
          {setting("annual_discount_pct", "Annual discount (%)", "0.1")}
          {setting("usd_to_tzs", "USD to TZS rate", "0.01")}
          {setting("calculator_max_calls", "Calculator max calls")}
        </div>
      </Block>

      <Block title="Invoices" description="When invoices are due, when auditing pauses, and tax.">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {setting("invoice_due_days", "Due after (days)")}
          {setting("suspend_after_days", "Pause auditing when overdue (days)")}
          <Field name="tax_label" label="Tax name" value={taxLabel} maxLength={20} onChange={(e) => setTaxLabel(e.target.value)} />
          {setting("tax_pct", "Tax (%), 0 for none", "0.01")}
        </div>
      </Block>

      <Block title="Volume tiers" description="The whole month's volume is billed at the tier it falls in. Each tier runs from its start to the next tier's start.">
        <div className="grid max-w-xl gap-2">
          <div className="text-muted-foreground grid grid-cols-[1fr_1fr_2.5rem] gap-2 text-xs">
            <span>From (calls a month)</span>
            <span>USD per call</span>
          </div>
          {rows.map((r, i) => (
            <div key={r.key} className="grid grid-cols-[1fr_1fr_2.5rem] gap-2">
              <Input name="tier_min" type="number" min={0} step={1} aria-label={`Tier ${i + 1} starts at`} value={r.min} onChange={(e) => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, min: e.target.value } : x)))} required />
              <Input name="tier_price" type="number" min={0.0001} step={0.0001} aria-label={`Tier ${i + 1} price per call`} value={r.price} onChange={(e) => setRows((p) => p.map((x) => (x.key === r.key ? { ...x, price: e.target.value } : x)))} required />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove tier ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setRows((p) => [...p, { key: Date.now(), min: "", price: "" }])}>
            <Plus /> Add tier
          </Button>
        </div>
      </Block>

      {preview && (
        <Block title="Preview" description="What a customer would pay at these volumes, using the same calculator as the landing page.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Calls a month</th>
                  <th className="py-1.5 pr-4 text-right font-medium">Monthly</th>
                  <th className="py-1.5 pr-4 text-right font-medium">Annual, per month</th>
                  <th className="py-1.5 text-right font-medium">TZS a month</th>
                </tr>
              </thead>
              <tbody className="divide-y border-t tabular-nums">
                {preview.map(({ calls, q, rate }) => (
                  <tr key={calls}>
                    <td className="py-2 pr-4">{calls.toLocaleString("en-US")}</td>
                    <td className="py-2 pr-4 text-right">
                      {formatUsd(q.monthlyUsd)}
                      {q.minimumApplied && <span className="text-muted-foreground"> (minimum)</span>}
                    </td>
                    <td className="py-2 pr-4 text-right">{formatUsd(q.annualMonthlyUsd)}</td>
                    <td className="py-2 text-right">{formatTzs(q.monthlyUsd, rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}

      <div className="bg-background/95 sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <p className="text-muted-foreground mr-auto text-sm">Saving updates the landing page and the next invoices.</p>
        <SubmitButton className="w-auto">Save and publish pricing</SubmitButton>
      </div>
    </form>
  );
}

function Block({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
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
