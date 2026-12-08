"use client";

import { useActionState } from "react";
import { signUp } from "../actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

export function SignupForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signUp, undefined);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage message={state?.message} ok={state?.ok} />
      <Field name="fullName" label="Full name" autoComplete="name" defaultValue={state?.values?.fullName} required error={state?.errors?.fullName} />
      <Field name="email" label="Work email" type="email" autoComplete="email" defaultValue={state?.values?.email} required error={state?.errors?.email} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={10}
        error={state?.errors?.password}
        hint="10+ characters, a letter and a number"
      />
      <SubmitButton>Create account</SubmitButton>
    </form>
  );
}
