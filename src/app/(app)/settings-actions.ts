"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { fieldErrors } from "@/lib/validation/auth";
import type { FormState } from "@/app/(auth)/actions";
import type { Database } from "@/lib/supabase/database.types";
import { createOrgSchema, profileColumns, profileInput, workspaceProfileSchema } from "@/lib/validation/org";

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

const orgId = z.string().uuid();

const privacySchema = z.object({
  orgId,
  allowedGoogleDomain: domain,
  retentionDaysAudio: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number({ message: "Enter a number of days" }).int().min(1, "At least 1 day").max(3650, "At most 3,650 days").nullable()),
  piiRedactionEnabled: z.string().optional().transform((v) => v === "on"),
  dataResidency: z.enum(["eu-central", "af-south", "in-country-tz", "in-country-ke"]),
});

const detailsSchema = z
  .object({ orgId, defaultLocale: z.enum(["en", "sw"]) })
  .merge(createOrgSchema.pick({ name: true, industry: true, country: true }));

const teamSchema = workspaceProfileSchema.extend({ orgId }).merge(createOrgSchema.pick({ expectedMonthlyCalls: true }));

/** Applies an update the caller may make (RLS: owners and admins) and records it. */
async function saveOrg(
  id: string,
  userId: string,
  update: Database["public"]["Tables"]["organizations"]["Update"],
  what: string,
): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("organizations").update(update).eq("id", id).select("slug").single();
  if (error || !data) return { message: "You don't have permission to change these settings." };
  await audit({
    action: "org.settings_updated",
    actorId: userId,
    orgId: id,
    entityType: "organization",
    entityId: id,
    metadata: { section: what, ...update },
  });
  revalidatePath(`/app/${data.slug}`, "layout");
  return { ok: true, message: "Saved." };
}

export async function updateCompanyDetails(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = detailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  return saveOrg(
    d.orgId,
    user.id,
    { name: d.name, industry: d.industry, country: d.country, default_locale: d.defaultLocale },
    "details",
  );
}

export async function updateTeamProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = teamSchema.safeParse(profileInput(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  return saveOrg(
    d.orgId,
    user.id,
    { ...profileColumns(d), expected_monthly_calls: d.expectedMonthlyCalls },
    "team",
  );
}

export async function updateOrganization(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = privacySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  return saveOrg(
    d.orgId,
    user.id,
    {
      allowed_google_domain: d.allowedGoogleDomain || null,
      retention_days_audio: d.retentionDaysAudio,
      pii_redaction_enabled: d.piiRedactionEnabled,
      data_residency: d.dataResidency,
    },
    "privacy",
  );
}
