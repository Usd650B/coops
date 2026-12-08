"use client";

import { useActionState } from "react";
import { createOrganization } from "../org-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { COUNTRIES, INDUSTRIES, VOLUME_BANDS } from "@/lib/validation/org";

export function CreateOrgForm() {
  const [state, action] = useActionState(createOrganization, undefined);
  return (
    <form action={action} className="grid gap-5" noValidate>
      <FormMessage message={state?.message} ok={state?.ok} />
      <Field name="name" label="Organization name" placeholder="e.g. Mwanga Bank Contact Center" required error={state?.errors?.name} />
      <div className="grid gap-5 sm:grid-cols-2">
        <NativeSelect name="industry" label="Industry" defaultValue="" required error={state?.errors?.industry}>
          <option value="" disabled>
            Choose…
          </option>
          {INDUSTRIES.map((i) => (
            <option key={i.value} value={i.value}>
              {i.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="country" label="Country" defaultValue="TZ" required error={state?.errors?.country}>
          {COUNTRIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <NativeSelect
        name="expectedMonthlyCalls"
        label="Recorded calls per month"
        defaultValue="5000"
        error={state?.errors?.expectedMonthlyCalls}
      >
        {VOLUME_BANDS.map((b) => (
          <option key={b.value} value={b.value}>
            {b.label}
          </option>
        ))}
      </NativeSelect>
      <SubmitButton>Create organization</SubmitButton>
    </form>
  );
}
