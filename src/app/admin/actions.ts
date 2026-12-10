"use server";

import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { bool, friendlyDbError, num, str, type AdminState } from "@/lib/admin/form";
import { audit } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

function revalidateMarketing() {
  revalidatePath("/");
  revalidatePath("/sw");
}

// ---------------------------------------------------------------- UGC

export async function saveUgc(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const kind = fd.get("kind") === "photo" ? "photo" : "video";
  const videoSource = str(fd, "video_source") as "mux" | "cloudflare" | "storage" | null;
  const row = {
    kind,
    title: str(fd, "title") ?? "",
    person_name: str(fd, "person_name"),
    person_role: str(fd, "person_role"),
    company: str(fd, "company"),
    video_source: kind === "video" ? videoSource : null,
    playback_id: kind === "video" && videoSource !== "storage" ? str(fd, "playback_id") : null,
    cloudflare_customer_code: videoSource === "cloudflare" ? str(fd, "cloudflare_customer_code") : null,
    storage_path: str(fd, "storage_path"),
    poster_path: str(fd, "poster_path"),
    captions_path: str(fd, "captions_path"),
    alt_text: str(fd, "alt_text"),
    width: num(fd, "width"),
    height: num(fd, "height"),
    blur_data_url: str(fd, "blur_data_url"),
    consent_confirmed: bool(fd, "consent_confirmed"),
    consent_note: str(fd, "consent_note"),
    published: bool(fd, "published"),
    sort_order: num(fd, "sort_order") ?? 0,
  } as const;
  if (!row.title) return { ok: false, message: "Title is required." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("ugc_assets").insert({ ...row, created_by: user.id }).select("id").single();
  if (error) return { ok: false, message: friendlyDbError(error.message) };
  await audit({ action: "marketing.ugc_created", actorId: user.id, entityType: "ugc_asset", entityId: data.id, metadata: { kind, published: row.published } });
  revalidateMarketing();
  revalidatePath("/admin/marketing");
  return { ok: true, message: "Saved." };
}

export async function setUgcPublished(fd: FormData) {
  const user = await requireSuperAdmin();
  const id = String(fd.get("id"));
  const published = fd.get("published") === "true";
  const supabase = await createClient();
  const { error } = await supabase.from("ugc_assets").update({ published }).eq("id", id);
  if (!error) {
    await audit({ action: published ? "marketing.ugc_published" : "marketing.ugc_unpublished", actorId: user.id, entityType: "ugc_asset", entityId: id });
    revalidateMarketing();
  }
  revalidatePath("/admin/marketing");
}

export async function setUgcConsent(fd: FormData) {
  const user = await requireSuperAdmin();
  const id = String(fd.get("id"));
  const consent = fd.get("consent") === "true";
  const supabase = await createClient();
  // Withdrawing consent also unpublishes.
  const { error } = await supabase
    .from("ugc_assets")
    .update(consent ? { consent_confirmed: true } : { consent_confirmed: false, published: false })
    .eq("id", id);
  if (!error) {
    await audit({ action: consent ? "marketing.ugc_consent_confirmed" : "marketing.ugc_consent_withdrawn", actorId: user.id, entityType: "ugc_asset", entityId: id });
    revalidateMarketing();
  }
  revalidatePath("/admin/marketing");
}

export async function deleteUgc(fd: FormData) {
  const user = await requireSuperAdmin();
  const id = String(fd.get("id"));
  const supabase = await createClient();
  const { data } = await supabase.from("ugc_assets").select("storage_path, poster_path, captions_path").eq("id", id).single();
  const { error } = await supabase.from("ugc_assets").delete().eq("id", id);
  if (!error) {
    const files = [data?.storage_path, data?.poster_path, data?.captions_path].filter((p): p is string => !!p);
    if (files.length) await supabase.storage.from("marketing").remove(files);
    await audit({ action: "marketing.ugc_deleted", actorId: user.id, entityType: "ugc_asset", entityId: id });
    revalidateMarketing();
  }
  revalidatePath("/admin/marketing");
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
  };
  if (Object.values(settings).some((v) => v === null || v < 0)) return { ok: false, message: "Every setting needs a number of 0 or more." };
  if (settings.annual_discount_pct! > 90) return { ok: false, message: "Annual discount must be 90% or less." };
  if (settings.invoice_due_days! < 1 || settings.invoice_due_days! > 90) return { ok: false, message: "Invoices must be due within 1 to 90 days." };
  if (settings.suspend_after_days! < 1 || settings.suspend_after_days! > 365) return { ok: false, message: "The overdue grace period must be 1 to 365 days." };
  if (settings.tax_pct! > 100) return { ok: false, message: "Tax must be 100% or less." };
  const taxLabel = String(fd.get("tax_label") ?? "").trim() || "VAT";
  if (taxLabel.length > 20) return { ok: false, message: "Keep the tax name to 20 characters." };

  // Tiers arrive as parallel arrays; ranges must be contiguous from 0 with one open-ended last tier.
  const mins = fd.getAll("tier_min").map(Number);
  const prices = fd.getAll("tier_price").map(Number);
  if (mins.length === 0 || mins.length !== prices.length) return { ok: false, message: "Add at least one tier." };
  if (mins.some((m) => !Number.isInteger(m) || m < 0) || prices.some((p) => !Number.isFinite(p) || p <= 0)) {
    return { ok: false, message: "Tier minimums must be whole numbers and prices above 0." };
  }
  const sorted = mins.map((m, i) => ({ min: m, price: prices[i]! })).sort((a, b) => a.min - b.min);
  if (sorted[0]!.min !== 0) return { ok: false, message: "The first tier must start at 0 calls." };
  if (new Set(sorted.map((t) => t.min)).size !== sorted.length) return { ok: false, message: "Two tiers start at the same volume." };
  const tiers = sorted.map((t, i) => ({ min_calls: t.min, max_calls: sorted[i + 1]?.min ?? null, price_per_call_usd: t.price, sort_order: i }));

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
  revalidatePath("/admin/demo-requests");
}
