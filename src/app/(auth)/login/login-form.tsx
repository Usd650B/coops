"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInWithPassword } from "../actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signInWithPassword, undefined);
  return (
    <form action={action} className="grid gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormMessage message={state?.message} ok={state?.ok} />
      <Field name="email" label="Work email" type="email" autoComplete="email" defaultValue={state?.values?.email} required error={state?.errors?.email} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        error={state?.errors?.password}
        hint={
          <Link href="/forgot-password" className="text-foreground underline-offset-4 hover:underline">
            Forgot password?
          </Link>
        }
      />
      <SubmitButton>Log in</SubmitButton>
    </form>
  );
}
