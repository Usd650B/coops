"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { activateBilling, payInvoice, saveBillingDetails } from "@/app/(app)/billing-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type BillingDetails = {
  billingName: string;
  billingEmail: string;
  taxId: string;
  billingAddress: string;
  preferredCurrency: "USD" | "TZS";
};

function useSavedToast(state: { ok?: boolean; message?: string } | undefined) {
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message ?? "Saved.");
      router.refresh();
    }
  }, [state, router]);
}

export function BillingDetailsForm({ orgId, initial }: { orgId: string; initial: BillingDetails }) {
  const [state, action] = useActionState(saveBillingDetails, undefined);
  useSavedToast(state);
  const e = state?.errors;
  const val = (k: keyof BillingDetails) => state?.values?.[k] ?? initial[k];
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <FormMessage message={state?.ok ? undefined : state?.message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="billingName" label="Name on invoices" defaultValue={val("billingName")} error={e?.billingName} autoComplete="organization" required />
        <Field name="billingEmail" label="Invoice email" type="email" defaultValue={val("billingEmail")} error={e?.billingEmail} autoComplete="email" required />
        <Field name="taxId" label="Tax ID (TIN)" defaultValue={val("taxId")} error={e?.taxId} hint="Optional" />
        <NativeSelect name="preferredCurrency" label="Pay in" defaultValue={val("preferredCurrency")}>
          <option value="USD">US dollars (USD)</option>
          <option value="TZS">Tanzanian shillings (TZS)</option>
        </NativeSelect>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="billingAddress">Billing address</Label>
        <Textarea id="billingAddress" name="billingAddress" rows={3} defaultValue={val("billingAddress")} maxLength={500} />
      </div>
      <div>
        <SubmitButton>Save billing details</SubmitButton>
      </div>
    </form>
  );
}

export function ActivateBillingForm({
  orgId,
  mode,
  monthlyNote,
  annualNote,
  disabledReason,
}: {
  orgId: string;
  mode: "start" | "annual";
  monthlyNote: string;
  annualNote: string;
  disabledReason?: string;
}) {
  const [state, action] = useActionState(activateBilling, undefined);
  useSavedToast(state);
  const [period, setPeriod] = useState<"monthly" | "annual">(mode === "annual" ? "annual" : "monthly");
  const options =
    mode === "annual"
      ? ([{ value: "annual", title: "Annual commitment", body: annualNote }] as const)
      : ([
          { value: "monthly", title: "Monthly", body: monthlyNote },
          { value: "annual", title: "Annual commitment", body: annualNote },
        ] as const);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="period" value={period} />
      <FormMessage message={state?.ok ? undefined : state?.message} />
      <fieldset className="grid gap-2">
        <legend className="sr-only">Billing period</legend>
        {options.map((o) => (
          <label
            key={o.value}
            className={cn("flex cursor-pointer gap-3 rounded-lg border p-3", period === o.value && "border-brand-ink bg-muted/50")}
          >
            <input
              type="radio"
              name="periodChoice"
              value={o.value}
              checked={period === o.value}
              onChange={() => setPeriod(o.value)}
              className="mt-1"
            />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{o.title}</span>
              <span className="text-muted-foreground text-sm">{o.body}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="accept" className="mt-1" aria-invalid={!!state?.errors?.accept} />
        <span>
          I accept the{" "}
          <Link href="/legal/terms" className="underline" target="_blank">
            Terms of Service
          </Link>{" "}
          for paid use, on behalf of my organization.
        </span>
      </label>
      {state?.errors?.accept && (
        <p className="text-destructive text-sm" role="alert">
          {state.errors.accept}
        </p>
      )}
      <div>
        <SubmitButton disabled={!!disabledReason}>{mode === "annual" ? "Switch to annual" : "Set up billing"}</SubmitButton>
        {disabledReason && <p className="text-muted-foreground mt-2 text-sm">{disabledReason}</p>}
      </div>
    </form>
  );
}

export function PayInvoiceForm({
  orgId,
  invoiceId,
  providers,
  amounts,
  defaultCurrency,
}: {
  orgId: string;
  invoiceId: string;
  providers: { id: string; label: string }[];
  amounts: { USD: string; TZS: string };
  defaultCurrency: "USD" | "TZS";
}) {
  const [state, action] = useActionState(payInvoice, undefined);
  const [currency, setCurrency] = useState(defaultCurrency);
  if (!providers.length)
    return (
      <p className="text-muted-foreground text-sm">
        Online payment isn&apos;t set up yet. Contact Coops support to pay by bank transfer.
      </p>
    );
  return (
    <form action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <FormMessage message={state?.message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <NativeSelect name="provider" label="Pay with" defaultValue={providers[0]!.id}>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          name="currency"
          label="Currency"
          value={currency}
          onChange={(ev) => setCurrency(ev.target.value as "USD" | "TZS")}
        >
          <option value="USD">USD: {amounts.USD}</option>
          <option value="TZS">TZS: {amounts.TZS}</option>
        </NativeSelect>
      </div>
      <div>
        <SubmitButton>Pay {currency === "TZS" ? amounts.TZS : amounts.USD}</SubmitButton>
        <p className="text-muted-foreground mt-2 text-sm">
          You&apos;ll finish on the provider&apos;s secure page, by card or mobile money. Coops never sees your card or
          wallet details.
        </p>
      </div>
    </form>
  );
}
