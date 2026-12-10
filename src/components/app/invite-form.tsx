"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { inviteMembers, type InviteResult } from "@/app/(app)/org-actions";
import { FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ASSIGNABLE_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from "@/lib/orgs/roles";

export function InviteForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState<InviteResult, FormData>(
    inviteMembers,
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <form ref={formRef} action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      {!state?.ok && <FormMessage message={state?.message} />}
      <div className="grid gap-2">
        <Label htmlFor="emails">Email addresses</Label>
        <Textarea
          id="emails"
          name="emails"
          rows={3}
          placeholder="neema@yourbank.co.tz, juma@yourbank.co.tz"
          aria-invalid={!!state?.errors?.emails}
          aria-describedby="emails-hint"
        />
        {state?.errors?.emails ? (
          <p className="text-destructive text-sm" role="alert">
            {state.errors.emails}
          </p>
        ) : (
          <p id="emails-hint" className="text-muted-foreground text-xs">
            Separate with commas or new lines. Up to 50 at a time.
          </p>
        )}
      </div>
      <NativeSelect
        name="role"
        label="Role"
        defaultValue="qa_lead"
        error={state?.errors?.role}
      >
        {ASSIGNABLE_ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]} — {ROLE_DESCRIPTIONS[r]}
          </option>
        ))}
      </NativeSelect>
      <SubmitButton className="w-fit">Send invitations</SubmitButton>
    </form>
  );
}
