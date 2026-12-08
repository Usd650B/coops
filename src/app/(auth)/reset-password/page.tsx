"use client";

import { useActionState } from "react";
import { resetPassword } from "../actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

/** Reached via /auth/confirm?type=recovery, which signs the user in with a recovery session. */
export default function ResetPasswordPage() {
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="font-serif text-4xl leading-[1.05]">Choose a new password</h1>
        <p className="text-muted-foreground">You&apos;ll be signed out on other devices.</p>
      </div>
      <form action={action} className="grid gap-4" noValidate>
        <FormMessage message={state?.message} ok={state?.ok} />
        <Field name="password" label="New password" type="password" autoComplete="new-password" required error={state?.errors?.password} hint="10+ characters, a letter and a number" />
        <Field name="confirm" label="Confirm password" type="password" autoComplete="new-password" required error={state?.errors?.confirm} />
        <SubmitButton>Update password</SubmitButton>
      </form>
    </div>
  );
}
