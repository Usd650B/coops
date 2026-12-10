"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { can, type Permission } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fieldErrors } from "@/lib/validation/auth";
import { startPayment, verifyPayment } from "@/lib/billing/service";
import type { FormState } from "@/app/(auth)/actions";

/**
 * Billing actions. Billing details and activation go through SECURITY DEFINER functions that
 * re-check the owner role. Payments are created with the service role after the same check,
 * because the payment row must exist before the provider's checkout is opened.
 */

async function requireBilling(orgId: string, permission: Permission = "billing.manage") {
  const user = await requireUser();
  const membership = (await getMemberships()).find((m) => m.organization.id === orgId);
  if (!membership || !can(membership.role, permission)) throw new Error("Only the organization's owner can do that.");
  return { user, org: membership.organization };
}

const detailsSchema = z.object({
  orgId: z.string().uuid(),
  billingName: z.string().trim().min(2, "Enter the name to put on invoices").max(200),
  billingEmail: z.string().trim().toLowerCase().email("Enter an email address for invoices").max(320),
  taxId: z.string().trim().max(60).default(""),
  billingAddress: z.string().trim().max(500).default(""),
  preferredCurrency: z.enum(["USD", "TZS"]),
});

export async function saveBillingDetails(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = Object.fromEntries(
    ["billingName", "billingEmail", "taxId", "billingAddress", "preferredCurrency"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const parsed = detailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const d = parsed.data;
  let ctx;
  try {
    ctx = await requireBilling(d.orgId);
  } catch (e) {
    return { message: (e as Error).message, values };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_billing_details", {
    p_org: d.orgId,
    p_name: d.billingName,
    p_email: d.billingEmail,
    p_tax_id: d.taxId,
    p_address: d.billingAddress,
    p_currency: d.preferredCurrency,
  });
  if (error) return { message: "Couldn't save billing details. Try again.", values };
  await audit({ action: "billing.details_updated", actorId: ctx.user.id, orgId: d.orgId, entityType: "subscription", entityId: d.orgId });
  revalidatePath(`/app/${ctx.org.slug}`, "layout");
  return { ok: true, message: "Billing details saved.", values };
}

const activateSchema = z.object({
  orgId: z.string().uuid(),
  period: z.enum(["monthly", "annual"]),
  accept: z.literal("on", { error: "Accept the terms to continue" }),
});

export async function activateBilling(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = activateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: { period: String(formData.get("period") ?? "monthly") } };
  const d = parsed.data;
  let ctx;
  try {
    ctx = await requireBilling(d.orgId);
  } catch (e) {
    return { message: (e as Error).message };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("activate_billing", { p_org: d.orgId, p_period: d.period });
  if (error)
    return {
      message: error.message.includes("billing details missing")
        ? "Add the invoice name and email first."
        : "Couldn't set up billing. Try again.",
    };
  await audit({
    action: "billing.activated",
    actorId: ctx.user.id,
    orgId: d.orgId,
    entityType: "subscription",
    entityId: d.orgId,
    metadata: { period: d.period },
  });
  revalidatePath(`/app/${ctx.org.slug}`, "layout");
  return {
    ok: true,
    message: d.period === "annual" ? "Annual billing is on. Calls are audited again." : "Billing is set up. Calls are audited again.",
  };
}

const paySchema = z.object({
  orgId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  provider: z.enum(["dpo", "flutterwave", "test"]),
  currency: z.enum(["USD", "TZS"]),
});

export async function payInvoice(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = paySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { message: "Choose how to pay." };
  const d = parsed.data;
  let ctx;
  try {
    ctx = await requireBilling(d.orgId);
  } catch (e) {
    return { message: (e as Error).message };
  }
  const result = await startPayment({ ...d, userId: ctx.user.id });
  if (!result.ok) return { message: result.message };
  await audit({
    action: "billing.payment_started",
    actorId: ctx.user.id,
    orgId: d.orgId,
    entityType: "invoice",
    entityId: d.invoiceId,
    metadata: { provider: d.provider, currency: d.currency },
  });
  redirect(result.checkoutUrl);
}

/**
 * Development-only checkout: records the outcome the "provider" will report, then does what the
 * return route does. (Redirecting a server action into a route handler would leave the client
 * router on the API URL.)
 */
export async function completeTestCheckout(formData: FormData) {
  if (process.env.NODE_ENV === "production") throw new Error("Not available");
  const id = z.string().uuid().parse(formData.get("paymentId"));
  const outcome = z.enum(["paid", "declined", "back"]).parse(formData.get("outcome"));
  const admin = createAdminClient();
  const { data: payment } = await admin.from("payments").select("org_id, invoice_id, raw, provider").eq("id", id).single();
  if (!payment || payment.provider !== "test") throw new Error("Not a test payment");
  const { org } = await requireBilling(payment.org_id);
  if (outcome !== "back")
    await admin
      .from("payments")
      .update({ raw: { ...((payment.raw ?? {}) as Record<string, unknown>), test_outcome: outcome } })
      .eq("id", id);
  const fresh = await verifyPayment(id, { cancelledByPayer: outcome === "back" });
  redirect(`/app/${org.slug}/settings/billing/invoices/${payment.invoice_id}?payment=${fresh?.status ?? "pending"}`);
}
