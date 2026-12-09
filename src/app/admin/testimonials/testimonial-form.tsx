"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import type { AdminState } from "@/lib/admin/form";
import { saveTestimonial } from "../actions";

export function TestimonialForm() {
  const [state, action] = useActionState<AdminState, FormData>(saveTestimonial, undefined);
  const [consent, setConsent] = useState(false);
  return (
    <form action={action} className="bg-card grid gap-5 rounded-xl border p-6">
      <FormMessage message={state?.message} ok={state?.ok} />
      <div className="grid gap-2">
        <Label htmlFor="quote">Quote (their exact words)</Label>
        <Textarea id="quote" name="quote" rows={3} required maxLength={600} />
      </div>
      <div className="grid gap-5 sm:grid-cols-4">
        <NativeSelect name="locale" label="Language">
          <option value="en">English</option>
          <option value="sw">Kiswahili</option>
        </NativeSelect>
        <Field name="person_name" label="Person's name" required />
        <Field name="person_role" label="Role" />
        <Field name="company" label="Company" />
      </div>
      <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
        <div className="grid gap-2">
          <Label htmlFor="consent_note">Consent record</Label>
          <Textarea id="consent_note" name="consent_note" rows={2} placeholder="Where the signed approval of this exact wording is stored" />
        </div>
        <Field name="sort_order" label="Sort order" type="number" defaultValue={0} />
      </div>
      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Consent and publishing</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="consent_confirmed" className="accent-brand-ink mt-0.5 size-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I confirm this person approved this exact quote and attribution for the Coops website.</span>
        </label>
        <label className="flex items-start gap-3 text-sm aria-disabled:opacity-50" aria-disabled={!consent}>
          <input type="checkbox" name="published" className="accent-brand-ink mt-0.5 size-4" disabled={!consent} />
          <span>Publish on the landing page</span>
        </label>
      </fieldset>
      <SubmitButton className="sm:w-auto sm:justify-self-start">Save</SubmitButton>
    </form>
  );
}
