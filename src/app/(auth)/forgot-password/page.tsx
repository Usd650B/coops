"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft } from "lucide-react";
import { requestPasswordReset } from "../actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="font-serif text-4xl leading-[1.05]">Reset your password</h1>
        <p className="text-muted-foreground">We&apos;ll email you a link to choose a new one.</p>
      </div>
      <form action={action} className="grid gap-4" noValidate>
        <FormMessage message={state?.message} ok={state?.ok} />
        <Field name="email" label="Work email" type="email" autoComplete="email" defaultValue={state?.values?.email} required error={state?.errors?.email} />
        <SubmitButton>Send reset link</SubmitButton>
      </form>
      <Link href="/login" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to log in
      </Link>
    </div>
  );
}
