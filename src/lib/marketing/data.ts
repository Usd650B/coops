import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { logger } from "@/lib/logger";
import type { PricingSettings, PricingTier } from "@/lib/pricing/calculate";
import type { PricingPlanRow } from "@/lib/supabase/database.types";

export type Locale = "en" | "sw";

export type Testimonial = {
  id: string;
  quote: string;
  personName: string;
  personRole: string | null;
  company: string | null;
};

export type PricingData = { settings: PricingSettings; tiers: PricingTier[]; plans: PricingPlanRow[] };

export async function getTestimonials(locale: Locale): Promise<Testimonial[]> {
  try {
    const { data, error } = await createPublicClient()
      .from("testimonials")
      .select("id, quote, locale, person_name, person_role, company, sort_order")
      .eq("published", true)
      .eq("consent_confirmed", true)
      .order("sort_order");
    if (error) throw error;
    const rows = data ?? [];
    // Prefer quotes in the page language, then the rest.
    const ordered = [...rows.filter((r) => r.locale === locale), ...rows.filter((r) => r.locale !== locale)];
    return ordered.map((r) => ({
      id: r.id,
      quote: r.quote,
      personName: r.person_name,
      personRole: r.person_role,
      company: r.company,
    }));
  } catch (err) {
    logger.warn("marketing.testimonials_unavailable", { err: String(err) });
    return [];
  }
}

export async function getPricing(): Promise<PricingData | null> {
  try {
    const db = createPublicClient();
    const [settings, tiers, plans] = await Promise.all([
      db.from("pricing_settings").select("*").single(),
      db.from("pricing_tiers").select("*").order("min_calls"),
      db.from("pricing_plans").select("*").order("sort_order"),
    ]);
    if (settings.error || tiers.error || plans.error || !settings.data || !tiers.data?.length) {
      throw settings.error ?? tiers.error ?? plans.error ?? new Error("pricing not configured");
    }
    const s = settings.data;
    return {
      settings: {
        freePilotCalls: s.free_pilot_calls,
        monthlyMinimumUsd: Number(s.monthly_minimum_usd),
        annualDiscountPct: Number(s.annual_discount_pct),
        setupFeeUsd: Number(s.setup_fee_usd),
        rescoreRatePct: Number(s.rescore_rate_pct),
        audioRetentionDays: s.audio_retention_days,
        maxCallMinutes: s.max_call_minutes,
        enterpriseFromCalls: s.enterprise_from_calls,
        usdToTzs: Number(s.usd_to_tzs),
        calculatorMaxCalls: s.calculator_max_calls,
        isDraft: s.is_draft,
      },
      tiers: tiers.data.map((t) => ({
        minCalls: t.min_calls,
        maxCalls: t.max_calls,
        bandRatesUsd: (t.band_rates_usd ?? []).map(Number),
      })),
      plans: plans.data ?? [],
    };
  } catch (err) {
    logger.warn("marketing.pricing_unavailable", { err: String(err) });
    return null;
  }
}
