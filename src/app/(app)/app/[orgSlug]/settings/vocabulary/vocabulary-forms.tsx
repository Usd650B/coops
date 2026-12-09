"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X } from "lucide-react";
import {
  addVocabulary,
  deleteVocabularyTerm,
} from "@/app/(app)/agents-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function VocabularyForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState(addVocabulary, undefined);
  const [formKey, setFormKey] = useState(0);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      setFormKey((k) => k + 1);
      router.refresh();
    }
  }, [state, router]);

  return (
    <form
      key={formKey}
      action={action}
      className="grid max-w-xl gap-4"
      noValidate
    >
      <input type="hidden" name="orgId" value={orgId} />
      {!state?.ok && <FormMessage message={state?.message} />}
      <div className="grid gap-2">
        <Label htmlFor="terms">Terms</Label>
        <Textarea
          id="terms"
          name="terms"
          rows={4}
          placeholder={"M-Pesa\nTigo Pesa\nAkaunti ya Akiba"}
          defaultValue={state?.values?.terms}
          aria-invalid={!!state?.errors?.terms}
          aria-describedby={state?.errors?.terms ? "terms-error" : "terms-hint"}
        />
        {state?.errors?.terms ? (
          <p id="terms-error" className="text-alert text-sm">
            {state.errors.terms}
          </p>
        ) : (
          <p id="terms-hint" className="text-muted-foreground text-xs">
            One per line, or separated by commas.
          </p>
        )}
      </div>
      <Field
        name="category"
        label="Category"
        placeholder="Products (optional)"
        className="max-w-xs"
      />
      <SubmitButton className="w-auto justify-self-start">
        Add terms
      </SubmitButton>
    </form>
  );
}

export function VocabularyTerm({
  orgId,
  term,
}: {
  orgId: string;
  term: { id: string; term: string; category: string | null };
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <li className="bg-card inline-flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm">
      {term.term}
      {term.category && (
        <span className="text-muted-foreground text-xs">· {term.category}</span>
      )}
      <button
        type="button"
        disabled={pending}
        aria-label={`Remove ${term.term}`}
        className="text-muted-foreground hover:text-foreground hover:bg-muted ml-1 grid size-6 place-items-center rounded-full"
        onClick={() =>
          start(async () => {
            const res = await deleteVocabularyTerm(orgId, term.id);
            if (!res.ok) toast.error(res.message);
            router.refresh();
          })
        }
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}
