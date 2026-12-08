"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateProfile } from "@/app/(app)/settings-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";

export function ProfileForm({ fullName, locale }: { fullName: string; locale: "en" | "sw" }) {
  const [state, action] = useActionState(updateProfile, undefined);
  useEffect(() => {
    if (state?.ok) toast.success(state.message);
  }, [state]);
  return (
    <form action={action} className="grid max-w-sm gap-4" noValidate>
      {!state?.ok && <FormMessage message={state?.message} />}
      <Field name="fullName" label="Full name" defaultValue={fullName} autoComplete="name" error={state?.errors?.fullName} />
      <NativeSelect name="locale" label="Language" defaultValue={locale}>
        <option value="en">English</option>
        <option value="sw">Kiswahili</option>
      </NativeSelect>
      <SubmitButton className="w-fit">Save</SubmitButton>
    </form>
  );
}
