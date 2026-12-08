"use client";

import { useActionState } from "react";
import { resendVerification } from "../actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

export function ResendForm({ email }: { email?: string }) {
  const [state, action] = useActionState(resendVerification, undefined);
  return (
    <form action={action} className="grid gap-3" noValidate>
      <FormMessage message={state?.message} ok={state?.ok} />
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <Field name="email" label="Email" type="email" autoComplete="email" required error={state?.errors?.email} />
      )}
      <SubmitButton variant="outline">Resend link</SubmitButton>
    </form>
  );
}
