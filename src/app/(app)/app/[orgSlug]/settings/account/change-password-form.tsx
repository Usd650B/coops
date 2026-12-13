"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { changePassword } from "@/app/(auth)/actions";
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

const FIELDS = [
  {
    name: "currentPassword",
    label: "Current password",
    autoComplete: "current-password",
  },
  {
    name: "password",
    label: "New password",
    autoComplete: "new-password",
    description: "10 or more characters, with a letter and a number.",
  },
  {
    name: "confirm",
    label: "Confirm new password",
    autoComplete: "new-password",
  },
] as const;

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  const { formProps, dirty, cancel, saved } = useDirtyForm();
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      formProps.ref.current?.reset();
      saved();
    }
  }, [state, saved, formProps.ref]);
  return (
    <form action={action} {...formProps} noValidate>
      <Panel>
        <PanelHeader>
          <PanelTitle>Password</PanelTitle>
          <PanelDescription>
            Changing your password signs you out on other devices.
          </PanelDescription>
        </PanelHeader>
        {!state?.ok && state?.message && (
          <div className="px-6 pt-5">
            <FormMessage message={state.message} />
          </div>
        )}
        <PanelRows>
          {FIELDS.map((f) => {
            const error = state?.errors?.[f.name];
            return (
              <SettingRow
                key={f.name}
                label={f.label}
                htmlFor={f.name}
                description={"description" in f ? f.description : undefined}
                error={error}
              >
                <Input
                  id={f.name}
                  name={f.name}
                  type="password"
                  autoComplete={f.autoComplete}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${f.name}-error` : undefined}
                />
              </SettingRow>
            );
          })}
        </PanelRows>
        <PanelFormFooter
          dirty={dirty}
          onCancel={cancel}
          saveLabel="Change password"
        />
      </Panel>
    </form>
  );
}
