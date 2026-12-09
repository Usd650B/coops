"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateOrganization } from "@/app/(app)/settings-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";

type Props = {
  org: {
    id: string;
    name: string;
    allowedGoogleDomain: string;
    retentionDaysAudio: number | null;
    piiRedactionEnabled: boolean;
    dataResidency: string;
    defaultLocale: string;
  };
};

export function OrgSettingsForm({ org }: Props) {
  const [state, action] = useActionState(updateOrganization, undefined);
  useEffect(() => {
    if (state?.ok) toast.success(state.message);
  }, [state]);

  return (
    <form action={action} className="grid max-w-lg gap-5" noValidate>
      <input type="hidden" name="orgId" value={org.id} />
      {!state?.ok && <FormMessage message={state?.message} />}
      <Field name="name" label="Name" defaultValue={org.name} error={state?.errors?.name} />
      <Field
        name="allowedGoogleDomain"
        label="Restrict members to a domain"
        placeholder="yourbank.co.tz (optional)"
        defaultValue={org.allowedGoogleDomain}
        error={state?.errors?.allowedGoogleDomain}
        hint="Google Workspace"
      />
      <Field
        name="retentionDaysAudio"
        label="Delete call audio after (days)"
        type="number"
        min={1}
        max={3650}
        placeholder="Keep indefinitely"
        defaultValue={org.retentionDaysAudio ?? ""}
        error={state?.errors?.retentionDaysAudio}
        hint="Scores are kept"
      />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="piiRedactionEnabled" defaultChecked={org.piiRedactionEnabled} className="accent-brand-ink mt-1 size-4" />
        <span>
          <span className="font-medium">Redact personal data in transcripts</span>
          <span className="text-muted-foreground block">Card numbers, phone numbers and national ID numbers are masked before storage.</span>
        </span>
      </label>
      <NativeSelect name="dataResidency" label="Data residency" defaultValue={org.dataResidency}>
        <option value="eu-central">EU (Frankfurt) — current hosting</option>
        <option value="af-south">Africa (Cape Town) — planned</option>
        <option value="in-country-tz">In-country Tanzania — planned</option>
        <option value="in-country-ke">In-country Kenya — planned</option>
      </NativeSelect>
      <NativeSelect name="defaultLocale" label="Default language" defaultValue={org.defaultLocale}>
        <option value="en">English</option>
        <option value="sw">Kiswahili</option>
      </NativeSelect>
      <SubmitButton className="w-fit">Save changes</SubmitButton>
    </form>
  );
}
