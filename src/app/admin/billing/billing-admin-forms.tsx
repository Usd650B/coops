"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Input } from "@/components/ui/input";
import type { AdminState } from "@/lib/admin/form";
import { adminIssueInvoices, adminMarkPaid, adminRefreshStatuses, adminVoidInvoice } from "../billing-actions";

export function BillingRunButtons({ periodLabel }: { periodLabel: string }) {
  const [issued, issue] = useActionState<AdminState, FormData>(() => adminIssueInvoices(), undefined);
  const [refreshed, refresh] = useActionState<AdminState, FormData>(() => adminRefreshStatuses(), undefined);
  const state = issued ?? refreshed;
  return (
    <div className="grid gap-3">
      <FormMessage message={state?.message} ok={state?.ok} />
      <div className="flex flex-wrap gap-2">
        <form action={issue}>
          <SubmitButton size="sm">Issue invoices for {periodLabel}</SubmitButton>
        </form>
        <form action={refresh}>
          <SubmitButton size="sm" variant="outline">
            Refresh overdue statuses
          </SubmitButton>
        </form>
      </div>
      <p className="text-muted-foreground text-xs">
        Both also run on schedule: invoices on the 1st at 01:00, statuses daily at 07:00 (East Africa Time). Issuing
        twice is safe: an organization gets one invoice per month.
      </p>
    </div>
  );
}

export function InvoiceAdminForms({ invoiceId }: { invoiceId: string }) {
  const [paid, markPaid] = useActionState<AdminState, FormData>(adminMarkPaid, undefined);
  const [voided, voidIt] = useActionState<AdminState, FormData>(adminVoidInvoice, undefined);
  const state = paid ?? voided;
  return (
    <div className="grid gap-2">
      <FormMessage message={state?.message} ok={state?.ok} />
      <form action={markPaid} className="flex gap-2">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <Input name="note" placeholder="Bank reference" aria-label="Bank reference" className="h-8 w-40" required />
        <SubmitButton size="sm" variant="outline">
          Mark paid
        </SubmitButton>
      </form>
      <form action={voidIt} className="flex gap-2">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <Input name="reason" placeholder="Reason" aria-label="Reason to void" className="h-8 w-40" required />
        <SubmitButton size="sm" variant="ghost">
          Void
        </SubmitButton>
      </form>
    </div>
  );
}
