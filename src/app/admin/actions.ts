"use server";

import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { bool, friendlyDbError, num, str, type AdminState } from "@/lib/admin/form";
import { audit } from "@/lib/audit";
import { BAND_COUNT } from "@/lib/pricing/calculate";
import { createClient } from "@/lib/supabase/server";

function revalidateMarketing() {
  revalidatePath("/");
  revalidatePath("/sw");
}

// ---------------------------------------------------------------- Testimonials

export async function saveTestimonial(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const row = {
    quote: str(fd, "quote") ?? "",
    locale: fd.get("locale") === "sw" ? ("sw" as const) : ("en" as const),
    person_name: str(fd, "person_name") ?? "",
    person_role: str(fd, "person_role"),
    company: str(fd, "company"),
    photo_path: str(fd, "photo_path"),
    consent_confirmed: bool(fd, "consent_confirmed"),
    consent_note: str(fd, "consent_note"),
    published: bool(fd, "published"),
    sort_order: num(fd, "sort_order") ?? 0,
  };
  if (!row.quote || !row.person_name) return { ok: false, message: "Quote and person's name are required." };
  if (row.published && !row.consent_confirmed) return { ok: false, message: "Confirm consent before publishing." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("testimonials").insert({ ...row, created_by: user.id }).select("id").single();
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  await audit({ action: "marketing.testimonial_created", actorId: user.id, entityType: "testimonial", entityId: data.id });
  revalidateMarketing();
  revalidatePath("/admin/testimonials");
  return { ok: true, message: "Saved." };
}

export async function setTestimonialPublished(fd: FormData) {
  const user = await requireSuperAdmin();
  const id = String(fd.get("id"));
  const published = fd.get("published") === "true";
  const supabase = await createClient();
  const { error } = await supabase.from("testimonials").update({ published }).eq("id", id);
  if (!error) {
    await audit({ action: published ? "marketing.testimonial_published" : "marketing.testimonial_unpublished", actorId: user.id, entityType: "testimonial", entityId: id });
    revalidateMarketing();
  }
  revalidatePath("/admin/testimonials");
}

export async function deleteTestimonial(fd: FormData) {
  const user = await requireSuperAdmin();
  const id = String(fd.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("testimonials").delete().eq("id", id);
  if (!error) {
    await audit({ action: "marketing.testimonial_deleted", actorId: user.id, entityType: "testimonial", entityId: id });
    revalidateMarketing();
  }
  revalidatePath("/admin/testimonials");
}

// ---------------------------------------------------------------- Pricing

export async function savePricing(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const settings = {
    free_pilot_calls: num(fd, "free_pilot_calls"),
    monthly_minimum_usd: num(fd, "monthly_minimum_usd"),
    annual_discount_pct: num(fd, "annual_discount_pct"),
    usd_to_tzs: num(fd, "usd_to_tzs"),
    calculator_max_calls: num(fd, "calculator_max_calls"),
    invoice_due_days: num(fd, "invoice_due_days"),
    suspend_after_days: num(fd, "suspend_after_days"),
    tax_pct: num(fd, "tax_pct"),
    setup_fee_usd: num(fd, "setup_fee_usd"),
    rescore_rate_pct: num(fd, "rescore_rate_pct"),
    audio_retention_days: num(fd, "audio_retention_days"),
    max_call_minutes: num(fd, "max_call_minutes"),
    enterprise_from_calls: num(fd, "enterprise_from_calls"),
  };
  if (Object.values(settings).some((v) => v === null || v < 0)) return { ok: false, message: "Every setting needs a number of 0 or more." };
  if (settings.annual_discount_pct! > 90) return { ok: false, message: "Annual discount must be 90% or less." };
  if (settings.invoice_due_days! < 1 || settings.invoice_due_days! > 90) return { ok: false, message: "Invoices must be due within 1 to 90 days." };
  if (settings.suspend_after_days! < 1 || settings.suspend_after_days! > 365) return { ok: false, message: "The overdue grace period must be 1 to 365 days." };
  if (settings.tax_pct! > 100) return { ok: false, message: "Tax must be 100% or less." };
  if (settings.rescore_rate_pct! > 100) return { ok: false, message: "The re-score rate must be 100% or less." };
  if (settings.audio_retention_days! < 1 || settings.max_call_minutes! < 1 || settings.enterprise_from_calls! < 1)
    return { ok: false, message: "Audio retention, longest call and the custom-quote volume must be above 0." };
  const taxLabel = String(fd.get("tax_label") ?? "").trim() || "VAT";
  if (taxLabel.length > 20) return { ok: false, message: "Keep the tax name to 20 characters." };

  // Tiers arrive as parallel arrays (a start and five length-band rates each); ranges must be
  // contiguous from 0 with one open-ended last tier.
  const mins = fd.getAll("tier_min").map(Number);
  const bands = Array.from({ length: BAND_COUNT }, (_, b) => fd.getAll(`tier_rate_${b}`).map(Number));
  if (mins.length === 0 || bands.some((r) => r.length !== mins.length)) return { ok: false, message: "Add at least one tier." };
  if (mins.some((m) => !Number.isInteger(m) || m < 0) || bands.some((r) => r.some((p) => !Number.isFinite(p) || p <= 0))) {
    return { ok: false, message: "Tier starts must be whole numbers and every rate above 0." };
  }
  const sorted = mins
    .map((m, i) => ({ min: m, rates: bands.map((r) => r[i]!) }))
    .sort((a, b) => a.min - b.min);
  if (sorted[0]!.min !== 0) return { ok: false, message: "The first tier must start at 0 calls." };
  if (new Set(sorted.map((t) => t.min)).size !== sorted.length) return { ok: false, message: "Two tiers start at the same volume." };
  const tiers = sorted.map((t, i) => ({
    min_calls: t.min,
    max_calls: sorted[i + 1]?.min ?? null,
    band_rates_usd: t.rates,
    sort_order: i,
  }));

  const supabase = await createClient();
  const { error: sErr } = await supabase
    .from("pricing_settings")
    .update({ ...(settings as Record<string, number>), tax_label: taxLabel, is_draft: false, updated_by: user.id })
    .eq("id", true);
  if (sErr) return { ok: false, message: sErr.message };
  const { error: tErr } = await supabase.rpc("replace_pricing_tiers", { p_tiers: tiers });
  if (tErr) return { ok: false, message: tErr.message };

  await audit({ action: "marketing.pricing_updated", actorId: user.id, entityType: "pricing", metadata: { settings, tiers } });
  revalidateMarketing();
  revalidatePath("/admin/pricing");
  return { ok: true, message: "Pricing saved and published." };
}

// ---------------------------------------------------------------- Demo requests

export async function setDemoStatus(fd: FormData) {
  await requireSuperAdmin();
  const status = String(fd.get("status"));
  if (!["new", "contacted", "closed"].includes(status)) return;
  const supabase = await createClient();
  await supabase.from("demo_requests").update({ status: status as "new" | "contacted" | "closed" }).eq("id", String(fd.get("id")));
  revalidatePath("/admin", "layout");
}
