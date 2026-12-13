"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { audit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { issueMonthlyInvoices, refreshBillingStatuses } from "@/lib/billing/service";
import type { AdminState } from "@/lib/admin/form";

/** Super-admin billing operations. Every one is audit-logged. */

export async function adminIssueInvoices(): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const result = await issueMonthlyInvoices();
  await refreshBillingStatuses();
  await audit({ action: "billing.invoices_issued", actorId: user.id, entityType: "billing", metadata: { ...result.period, issued: result.issued } });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${result.issued} invoice${result.issued === 1 ? "" : "s"} issued for ${result.period.start}.` };
}

export async function adminRefreshStatuses(): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const { changed } = await refreshBillingStatuses();
  await audit({ action: "billing.statuses_refreshed", actorId: user.id, entityType: "billing", metadata: { changed } });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${changed} subscription${changed === 1 ? "" : "s"} changed status.` };
}

const markPaidSchema = z.object({
  invoiceId: z.string().uuid(),
  note: z.string().trim().min(3, "Add the bank reference").max(300),
});

/** Records a payment received outside the providers (e.g. bank transfer). */
export async function adminMarkPaid(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const parsed = markPaidSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const db = createAdminClient();
  const { data: invoice } = await db.from("invoices").select("id, org_id, status, total_usd").eq("id", parsed.data.invoiceId).single();
  if (!invoice || invoice.status !== "open") return { ok: false, message: "Only open invoices can be marked paid." };
  const { data: payment, error } = await db
    .from("payments")
    .insert({
      org_id: invoice.org_id,
      invoice_id: invoice.id,
      provider: "manual",
      amount: Number(invoice.total_usd),
      currency: "USD",
      note: parsed.data.note,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error || !payment) return { ok: false, message: "Couldn't record the payment." };
  const { error: settleErr } = await db.rpc("settle_payment", { p_payment: payment.id, p_raw: { recorded_by: user.id } });
  if (settleErr) return { ok: false, message: settleErr.message };
  await audit({
    action: "billing.invoice_marked_paid",
    actorId: user.id,
    orgId: invoice.org_id,
    entityType: "invoice",
    entityId: invoice.id,
    metadata: { note: parsed.data.note },
  });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Payment recorded." };
}

const voidSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(3, "Say why").max(300),
});

export async function adminVoidInvoice(_prev: AdminState, fd: FormData): Promise<AdminState> {
  const user = await requireSuperAdmin();
  const parsed = voidSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const db = createAdminClient();
  const { data: invoice } = await db
    .from("invoices")
    .update({ status: "void", voided_at: new Date().toISOString(), void_reason: parsed.data.reason })
    .eq("id", parsed.data.invoiceId)
    .eq("status", "open")
    .select("id, org_id")
    .maybeSingle();
  if (!invoice) return { ok: false, message: "Only open invoices can be voided." };
  await db.rpc("refresh_billing_status", { p_org: invoice.org_id });
  await audit({
    action: "billing.invoice_voided",
    actorId: user.id,
    orgId: invoice.org_id,
    entityType: "invoice",
    entityId: invoice.id,
    metadata: { reason: parsed.data.reason },
  });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Invoice voided." };
}
