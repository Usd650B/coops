import "server-only";
import { createPublicClient, marketingFileUrl } from "@/lib/supabase/public";
import { logger } from "@/lib/logger";
import type { PricingSettings, PricingTier } from "@/lib/pricing/calculate";
import type { PricingPlanRow } from "@/lib/supabase/database.types";

export type Locale = "en" | "sw";

export type UgcVideo = {
  id: string;
  title: string;
  personName: string | null;
  personRole: string | null;
  company: string | null;
  /** HLS manifest (mux/cloudflare) or direct file URL (storage). */
  src: string;
  type: "hls" | "file";
  poster: string | null;
  captions: string | null;
};

export type UgcPhoto = {
  id: string;
  title: string;
  personName: string | null;
  company: string | null;
  src: string;
  alt: string;
  width: number;
  height: number;
  blurDataURL: string | null;
};

export type Testimonial = {
  id: string;
  quote: string;
  personName: string;
  personRole: string | null;
  company: string | null;
  photo: string | null;
};

export type PricingData = { settings: PricingSettings; tiers: PricingTier[]; plans: PricingPlanRow[] };

const UGC_COLUMNS =
  "id, kind, title, person_name, person_role, company, video_source, playback_id, cloudflare_customer_code, storage_path, poster_path, captions_path, alt_text, width, height, blur_data_url, sort_order";

function videoUrls(row: {
  video_source: string | null;
  playback_id: string | null;
  cloudflare_customer_code: string | null;
  storage_path: string | null;
  poster_path: string | null;
}): Pick<UgcVideo, "src" | "type" | "poster"> | null {
  const customPoster = marketingFileUrl(row.poster_path);
  if (row.video_source === "mux" && row.playback_id) {
    return {
      src: `https://stream.mux.com/${row.playback_id}.m3u8`,
      type: "hls",
      poster: customPoster ?? `https://image.mux.com/${row.playback_id}/thumbnail.webp?width=540&fit_mode=preserve`,
    };
  }
  if (row.video_source === "cloudflare" && row.playback_id && row.cloudflare_customer_code) {
    const base = `https://customer-${row.cloudflare_customer_code}.cloudflarestream.com/${row.playback_id}`;
    return { src: `${base}/manifest/video.m3u8`, type: "hls", poster: customPoster ?? `${base}/thumbnails/thumbnail.jpg?height=960` };
  }
  if (row.video_source === "storage" && row.storage_path) {
    return { src: marketingFileUrl(row.storage_path)!, type: "file", poster: customPoster };
  }
  return null;
}

/** Published + consented UGC only (enforced by RLS). Errors → empty lists, so sections hide. */
export async function getUgc(): Promise<{ videos: UgcVideo[]; photos: UgcPhoto[] }> {
  try {
    const { data, error } = await createPublicClient()
      .from("ugc_assets")
      .select(UGC_COLUMNS)
      .eq("published", true)
      .eq("consent_confirmed", true)
      .order("sort_order")
      .limit(48);
    if (error) throw error;
    const videos: UgcVideo[] = [];
    const photos: UgcPhoto[] = [];
    for (const r of data ?? []) {
      if (r.kind === "video") {
        const urls = videoUrls(r);
        if (!urls) continue;
        videos.push({
          id: r.id,
          title: r.title,
          personName: r.person_name,
          personRole: r.person_role,
          company: r.company,
          captions: marketingFileUrl(r.captions_path),
          ...urls,
        });
      } else if (r.storage_path && r.alt_text) {
        photos.push({
          id: r.id,
          title: r.title,
          personName: r.person_name,
          company: r.company,
          src: marketingFileUrl(r.storage_path)!,
          alt: r.alt_text,
          width: r.width ?? 1200,
          height: r.height ?? 800,
          blurDataURL: r.blur_data_url,
        });
      }
    }
    return { videos, photos };
  } catch (err) {
    logger.warn("marketing.ugc_unavailable", { err: String(err) });
    return { videos: [], photos: [] };
  }
}

export async function getTestimonials(locale: Locale): Promise<Testimonial[]> {
  try {
    const { data, error } = await createPublicClient()
      .from("testimonials")
      .select("id, quote, locale, person_name, person_role, company, photo_path, sort_order")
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
      photo: marketingFileUrl(r.photo_path),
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
        usdToTzs: Number(s.usd_to_tzs),
        calculatorMaxCalls: s.calculator_max_calls,
        isDraft: s.is_draft,
      },
      tiers: tiers.data.map((t) => ({
        minCalls: t.min_calls,
        maxCalls: t.max_calls,
        pricePerCallUsd: Number(t.price_per_call_usd),
      })),
      plans: plans.data ?? [],
    };
  } catch (err) {
    logger.warn("marketing.pricing_unavailable", { err: String(err) });
    return null;
  }
}
