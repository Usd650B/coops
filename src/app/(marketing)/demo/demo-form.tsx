"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { requestDemo, type DemoState } from "./actions";

const VOLUMES = ["Under 2,000", "2,000–10,000", "10,000–50,000", "Over 50,000"];

export function DemoForm() {
  const [state, action] = useActionState<DemoState, FormData>(requestDemo, undefined);
  if (state?.ok) return <FormMessage ok message={state.message} />;
  const v = state?.values ?? {};
  const e = state?.errors ?? {};
  return (
    <form action={action} className="grid gap-5" noValidate>
      <FormMessage message={state?.message} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="name" label="Name" autoComplete="name" required defaultValue={v.name} error={e.name} />
        <Field name="email" label="Work email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
        <Field name="company" label="Company" autoComplete="organization" required defaultValue={v.company} error={e.company} />
        <Field name="country" label="Country" autoComplete="country-name" defaultValue={v.country} error={e.country} />
      </div>
      <NativeSelect name="monthly_calls" label="Calls per month" defaultValue={v.monthly_calls ?? ""}>
          <option value="">Prefer not to say</option>
          {VOLUMES.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
      </NativeSelect>
      <div className="grid gap-2">
        <Label htmlFor="message">What would you like to see?</Label>
        <Textarea id="message" name="message" rows={4} maxLength={2000} defaultValue={v.message} />
      </div>
      {/* Honeypot — hidden from people and assistive tech. */}
      <div aria-hidden="true" className="absolute -left-[9999px]">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <SubmitButton size="lg" className="sm:w-auto sm:justify-self-start">Request a demo</SubmitButton>
    </form>
  );
}
