"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getProfile, requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { checkRateLimit, RATE_LIMITS } from "@/lib/auth/rate-limit";
import { inviteEmail, sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { INVITE_TTL_DAYS, newInviteToken } from "@/lib/orgs/tokens";
import { ROLE_LABELS } from "@/lib/orgs/roles";
import { fieldErrors } from "@/lib/validation/auth";
import {
  changeRoleSchema,
  createOrgSchema,
  inviteSchema,
  profileColumns,
  profileInput,
  workspaceProfileSchema,
} from "@/lib/validation/org";
import { logger } from "@/lib/logger";
import type { FormState } from "@/app/(auth)/actions";
import type { OrgRole } from "@/lib/supabase/database.types";

export async function createOrganization(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const input = profileInput(formData);
  const org = createOrgSchema.safeParse(input);
  const profile = workspaceProfileSchema.safeParse(input);
  if (!org.success || !profile.success) {
    return {
      errors: {
        ...(org.success ? {} : fieldErrors(org.error)),
        ...(profile.success ? {} : fieldErrors(profile.error)),
      },
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_organization", {
    p_name: org.data.name,
    p_industry: org.data.industry,
    p_country: org.data.country,
    p_expected_monthly_calls: org.data.expectedMonthlyCalls,
  });
  if (error || !data) {
    return { message: error?.code === "54000" ? "You've reached the limit of workspaces you can create." : "We couldn't create the workspace. Please try again." };
  }
  // The creator is now the owner, so the update passes RLS. A failure here leaves a working
  // workspace without its profile, which can be filled in later under Settings > Company.
  const { error: profileError } = await supabase
    .from("organizations")
    .update({ ...profileColumns(profile.data), onboarded_at: new Date().toISOString() })
    .eq("id", data.id);
  if (profileError) {
    logger.warn("onboarding.profile_not_saved", { orgId: data.id, err: profileError.message });
  } else {
    await audit({ action: "org.onboarded", actorId: user.id, orgId: data.id, entityType: "organization", entityId: data.id });
  }
  redirect(`/app/${data.slug}`);
}

export type InviteResult = (NonNullable<FormState> & { sent?: string[]; skipped?: string[] }) | undefined;

export async function inviteMembers(_prev: InviteResult, formData: FormData): Promise<InviteResult> {
  const user = await requireUser();
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { orgId, emails, role } = parsed.data;

  if (!(await checkRateLimit(`invite:${user.id}`, RATE_LIMITS.invite))) {
    return { message: "You've sent a lot of invitations. Try again in an hour." };
  }

  const supabase = await createClient();
  const { data: allowed } = await supabase.rpc("has_org_role", { p_org: orgId, p_roles: ["owner", "admin"] });
  if (!allowed) return { message: "Only owners and admins can invite people." };
  const { data: org } = await supabase.from("organizations").select("id, name, slug, allowed_google_domain").eq("id", orgId).single();
  if (!org) return { message: "You don't have permission to invite people to this organization." };

  const blocked = org.allowed_google_domain
    ? emails.filter((e) => e.split("@")[1] !== org.allowed_google_domain)
    : [];
  if (blocked.length) {
    return { errors: { emails: `Only @${org.allowed_google_domain} addresses can join: ${blocked.join(", ")}` } };
  }

  const profile = await getProfile();
  const inviterName = profile?.full_name || user.email || "A teammate";
  const sent: string[] = [];
  const skipped: string[] = [];

  for (const email of emails) {
    // Revoke any previous pending invite for this address so only the newest link works.
    await supabase
      .from("invitations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("org_id", orgId)
      .eq("email", email)
      .is("accepted_at", null)
      .is("revoked_at", null);

    const { token, hash } = newInviteToken();
    const { data: inv, error } = await supabase
      .from("invitations")
      .insert({
        org_id: orgId,
        email,
        role,
        token_hash: hash,
        invited_by: user.id,
        expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000).toISOString(),
      })
      .select("id")
      .single();
    if (error || !inv) {
      skipped.push(email);
      continue;
    }
    const url = `${publicEnv.NEXT_PUBLIC_SITE_URL}/invite/${token}`;
    const { ok } = await sendEmail({
      to: email,
      ...inviteEmail({ orgName: org.name, inviterName, roleLabel: ROLE_LABELS[role], url, expiresDays: INVITE_TTL_DAYS }),
    });
    if (ok) {
      sent.push(email);
      await audit({ action: "invitation.sent", actorId: user.id, orgId, entityType: "invitation", entityId: inv.id, metadata: { email, role } });
    } else {
      skipped.push(email);
    }
  }

  revalidatePath(`/app/${org.slug}/settings/members`);
  return {
    ok: sent.length > 0,
    sent,
    skipped,
    message: sent.length
      ? `Sent ${sent.length} invitation${sent.length > 1 ? "s" : ""}.${skipped.length ? ` Couldn't send to ${skipped.join(", ")}.` : ""}`
      : "No invitations were sent. Please try again.",
  };
}

export async function revokeInvitation(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data } = await supabase
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .select("org_id, organizations(slug)")
    .single();
  if (data) {
    await audit({ action: "invitation.revoked", actorId: user.id, orgId: data.org_id, entityType: "invitation", entityId: id });
    const slug = (data as unknown as { organizations: { slug: string } | null }).organizations?.slug;
    if (slug) revalidatePath(`/app/${slug}/settings/members`);
  }
}

export async function acceptInvitation(token: string): Promise<{ error?: string; slug?: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: orgId, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error || !orgId) return { error: error?.message ?? "This invitation can't be used." };
  const { data: org } = await supabase.from("organizations").select("slug").eq("id", orgId).single();
  await audit({ action: "auth.joined_org", actorId: user.id, orgId });
  return { slug: org?.slug };
}

export async function changeMemberRole(formData: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  const parsed = changeRoleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid request" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("org_members")
    .update({ role: parsed.data.role as OrgRole })
    .eq("org_id", parsed.data.orgId)
    .eq("user_id", parsed.data.userId)
    .select("org_id")
    .single();
  if (error || !data) return { error: error?.message ?? "You don't have permission to change this role." };
  await audit({
    action: "member.role_changed",
    actorId: user.id,
    orgId: parsed.data.orgId,
    entityType: "user",
    entityId: parsed.data.userId,
    metadata: { role: parsed.data.role },
  });
  revalidatePath("/app", "layout");
  return {};
}

export async function removeMember(formData: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  const orgId = String(formData.get("orgId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("org_members")
    .delete({ count: "exact" })
    .eq("org_id", orgId)
    .eq("user_id", userId);
  if (error || !count) return { error: error?.message ?? "You don't have permission to remove this member." };
  await audit({ action: "member.removed", actorId: user.id, orgId, entityType: "user", entityId: userId });
  revalidatePath("/app", "layout");
  return {};
}

export async function switchOrganization(formData: FormData) {
  const user = await requireUser();
  const orgId = String(formData.get("orgId") ?? "");
  const slug = String(formData.get("slug") ?? "");
  const supabase = await createClient();
  await supabase.from("profiles").update({ last_org_id: orgId }).eq("id", user.id);
  redirect(`/app/${slug}`);
}
