"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { fieldErrors } from "@/lib/validation/auth";
import type { FormState } from "@/app/(auth)/actions";

const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name").max(120),
  locale: z.enum(["en", "sw"]),
});

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, locale: parsed.data.locale })
    .eq("id", user.id);
  if (error) return { message: "Couldn't save your profile." };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Profile saved." };
}

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/^@/, ""))
  .refine((v) => v === "" || /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v), "Enter a domain like yourbank.co.tz");

const orgSchema = z.object({
  orgId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  allowedGoogleDomain: domain,
  retentionDaysAudio: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int().min(1).max(3650).nullable()),
  piiRedactionEnabled: z.string().optional().transform((v) => v === "on"),
  dataResidency: z.enum(["eu-central", "af-south", "in-country-tz", "in-country-ke"]),
  defaultLocale: z.enum(["en", "sw"]),
});

export async function updateOrganization(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = orgSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({
      name: d.name,
      allowed_google_domain: d.allowedGoogleDomain || null,
      retention_days_audio: d.retentionDaysAudio,
      pii_redaction_enabled: d.piiRedactionEnabled,
      data_residency: d.dataResidency,
      default_locale: d.defaultLocale,
    })
    .eq("id", d.orgId)
    .select("slug")
    .single();
  if (error || !data) return { message: "You don't have permission to change these settings." };
  await audit({
    action: "org.settings_updated",
    actorId: user.id,
    orgId: d.orgId,
    entityType: "organization",
    entityId: d.orgId,
    metadata: {
      allowed_google_domain: d.allowedGoogleDomain || null,
      retention_days_audio: d.retentionDaysAudio,
      pii_redaction_enabled: d.piiRedactionEnabled,
      data_residency: d.dataResidency,
    },
  });
  revalidatePath(`/app/${data.slug}`, "layout");
  return { ok: true, message: "Organization settings saved." };
}
