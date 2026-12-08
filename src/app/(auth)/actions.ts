"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { audit } from "@/lib/audit";
import { checkRateLimit, RATE_LIMITS } from "@/lib/auth/rate-limit";
import { requestMeta } from "@/lib/auth/request-meta";
import {
  changePasswordSchema,
  fieldErrors,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  safeNext,
  signupSchema,
  type FieldErrors,
} from "@/lib/validation/auth";

export type FormState =
  | { ok?: boolean; message?: string; errors?: FieldErrors; values?: Record<string, string> }
  | undefined;

/** Echo back non-secret fields so React's post-action form reset doesn't wipe them. */
function keep(formData: FormData, ...keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}

const GENERIC_LOGIN_ERROR = "That email and password don't match. Try again or reset your password.";
const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";

async function siteUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  // Prefer the configured URL in production so links in emails are canonical.
  return process.env.NODE_ENV === "production" || !host ? publicEnv.NEXT_PUBLIC_SITE_URL : `${proto}://${host}`;
}

export async function signInWithPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = keep(formData, "email");
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { email, password, next } = parsed.data;

  const { ip } = await requestMeta();
  const [byIp, byEmail] = await Promise.all([
    checkRateLimit(`login:ip:${ip ?? "unknown"}`, { ...RATE_LIMITS.login, limit: RATE_LIMITS.login.limit * 3 }),
    checkRateLimit(`login:email:${email}`, RATE_LIMITS.login),
  ]);
  if (!byIp || !byEmail) {
    await audit({ action: "auth.sign_in_rate_limited", actorId: null, metadata: { email } });
    return { message: RATE_LIMITED, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    await audit({ action: "auth.sign_in_failed", actorId: null, metadata: { email, method: "password" } });
    if (error?.code === "email_not_confirmed") {
      redirect(`/verify-email?email=${encodeURIComponent(email)}`);
    }
    return { message: GENERIC_LOGIN_ERROR, values };
  }

  await audit({ action: "auth.sign_in", actorId: data.user.id, metadata: { method: "password" } });
  redirect(safeNext(next));
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = keep(formData, "fullName", "email");
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { email, password, fullName, next } = parsed.data;

  const { ip } = await requestMeta();
  if (!(await checkRateLimit(`signup:ip:${ip ?? "unknown"}`, RATE_LIMITS.signup))) {
    return { message: RATE_LIMITED, values };
  }

  const supabase = await createClient();
  const base = await siteUrl();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${base}/auth/confirm?next=${encodeURIComponent(safeNext(next, "/onboarding"))}`,
    },
  });

  if (error) {
    if (error.code === "weak_password") return { errors: { password: error.message }, values };
    // Don't reveal whether the email already exists.
    if (error.code !== "user_already_exists") return { message: "We couldn't create your account. Please try again.", values };
  }

  if (data.user) await audit({ action: "auth.sign_up", actorId: data.user.id, metadata: { method: "password" } });
  redirect(`/verify-email?email=${encodeURIComponent(email)}`);
}

export async function resendVerification(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  if (!(await checkRateLimit(`verify:email:${parsed.data.email}`, RATE_LIMITS.passwordReset))) {
    return { message: RATE_LIMITED };
  }
  const supabase = await createClient();
  const base = await siteUrl();
  await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: `${base}/auth/confirm?next=/onboarding` },
  });
  return { ok: true, message: "If an account is waiting for verification, we've sent a new link." };
}

export async function signInWithGoogle(formData: FormData) {
  const next = safeNext(formData.get("next")?.toString());
  const supabase = await createClient();
  const base = await siteUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${base}/auth/callback?next=${encodeURIComponent(next)}`,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) redirect("/login?error=oauth");
  redirect(data.url);
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: keep(formData, "email") };
  const { email } = parsed.data;

  const { ip } = await requestMeta();
  const allowed =
    (await checkRateLimit(`reset:ip:${ip ?? "unknown"}`, RATE_LIMITS.passwordReset)) &&
    (await checkRateLimit(`reset:email:${email}`, RATE_LIMITS.passwordReset));

  if (allowed) {
    const supabase = await createClient();
    const base = await siteUrl();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${base}/auth/confirm?next=/reset-password`,
    });
    await audit({ action: "auth.password_reset_requested", actorId: null, metadata: { email } });
  }
  // Same response either way: never reveal which emails have accounts.
  return { ok: true, message: "If that email has an account, a reset link is on its way. It expires in 1 hour." };
}

export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { message: "Your reset link has expired. Request a new one." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return error.code === "same_password"
      ? { errors: { password: "Choose a password you haven't used here before." } }
      : { message: error.message };
  }
  await audit({ action: "auth.password_reset", actorId: user.id });
  await supabase.auth.signOut({ scope: "others" });
  redirect("/app?toast=password-updated");
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { message: "Please sign in again." };

  if (!(await checkRateLimit(`change-password:${user.id}`, RATE_LIMITS.login))) return { message: RATE_LIMITED };

  // Re-verify the current password before changing it.
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });
  if (verifyError) return { errors: { currentPassword: "Current password is incorrect." } };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { message: error.message };

  await audit({ action: "auth.password_changed", actorId: user.id });
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true, message: "Password updated. Other sessions were signed out." };
}

export async function signOut() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.auth.signOut();
  if (user) await audit({ action: "auth.sign_out", actorId: user.id });
  redirect("/login");
}
