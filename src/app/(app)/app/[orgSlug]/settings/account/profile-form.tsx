"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateProfile } from "@/app/(app)/settings-actions";
import { FormMessage } from "@/components/auth/form-bits";
import {
  Panel,
  PanelDescription,
  PanelFormFooter,
  PanelHeader,
  PanelRows,
  PanelTitle,
  SettingRow,
  useDirtyForm,
} from "@/components/app/settings-panel";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/components/ui/native-select";

export function ProfileForm({
  fullName,
  email,
  locale,
}: {
  fullName: string;
  email: string;
  locale: "en" | "sw";
}) {
  const [state, action] = useActionState(updateProfile, undefined);
  const { formProps, dirty, cancel, saved } = useDirtyForm();
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      saved();
    }
  }, [state, saved]);
  const nameError = state?.errors?.fullName;
  return (
    <form action={action} {...formProps} noValidate>
      <Panel>
        <PanelHeader>
          <PanelTitle>Profile</PanelTitle>
          <PanelDescription>How you appear to your team.</PanelDescription>
        </PanelHeader>
        {!state?.ok && state?.message && (
          <div className="px-6 pt-5">
            <FormMessage message={state.message} />
          </div>
        )}
        <PanelRows>
          <SettingRow
            label="Email"
            htmlFor="email"
            description="Used to sign in. Contact support to change it."
          >
            <Input id="email" value={email} readOnly disabled />
          </SettingRow>
          <SettingRow label="Full name" htmlFor="fullName" error={nameError}>
            <Input
              id="fullName"
              name="fullName"
              defaultValue={fullName}
              autoComplete="name"
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "fullName-error" : undefined}
            />
          </SettingRow>
          <SettingRow
            label="Language"
            htmlFor="locale"
            description="For the app, reports and emails sent to you."
          >
            <SelectControl id="locale" name="locale" defaultValue={locale}>
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </SelectControl>
          </SettingRow>
        </PanelRows>
        <PanelFormFooter dirty={dirty} onCancel={cancel} />
      </Panel>
    </form>
  );
}
