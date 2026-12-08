"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { changePassword } from "@/app/(auth)/actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      ref.current?.reset();
    }
  }, [state]);
  return (
    <form ref={ref} action={action} className="grid max-w-sm gap-4" noValidate>
      {!state?.ok && <FormMessage message={state?.message} />}
      <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" error={state?.errors?.currentPassword} />
      <Field name="password" label="New password" type="password" autoComplete="new-password" error={state?.errors?.password} hint="10+ chars, letter + number" />
      <Field name="confirm" label="Confirm new password" type="password" autoComplete="new-password" error={state?.errors?.confirm} />
      <SubmitButton className="w-fit">Change password</SubmitButton>
    </form>
  );
}
