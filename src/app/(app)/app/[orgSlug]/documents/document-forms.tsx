"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  deleteReferenceDocument,
  setReferenceDocumentActive,
  uploadReferenceDocument,
  type DocumentResult,
} from "@/app/(app)/documents-actions";
import { FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DocumentCategory } from "@/lib/documents/categories";

const ACCEPT =
  ".pdf,.docx,.xlsx,.csv,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain,text/markdown";

export function UploadDocumentForm({
  orgId,
  category,
  compact = false,
}: {
  orgId: string;
  category?: DocumentCategory;
  compact?: boolean;
}) {
  const [state, action] = useActionState<DocumentResult, FormData>(
    uploadReferenceDocument,
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message);
      formRef.current?.reset();
    }
  }, [state]);

  const fileId = `doc-file-${category ?? "any"}`;
  if (compact)
    return (
      <form ref={formRef} action={action} className="grid gap-2">
        <input type="hidden" name="orgId" value={orgId} />
        {category && <input type="hidden" name="category" value={category} />}
        {state && !state.ok && <FormMessage message={state.message} />}
        <Label htmlFor={fileId} className="sr-only">
          File
        </Label>
        <Input
          id={fileId}
          name="file"
          type="file"
          accept={ACCEPT}
          required
          className="text-xs"
        />
        <SubmitButton size="sm" variant="outline" className="w-fit">
          Add file
        </SubmitButton>
      </form>
    );

  return (
    <form
      ref={formRef}
      action={action}
      className="bg-card grid gap-4 rounded-xl border p-5"
    >
      <input type="hidden" name="orgId" value={orgId} />
      {category && <input type="hidden" name="category" value={category} />}
      {state && !state.ok && <FormMessage message={state.message} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={fileId}>File</Label>
          <Input id={fileId} name="file" type="file" accept={ACCEPT} required />
          <p className="text-muted-foreground text-xs">
            PDF, Word, Excel, CSV or text. Up to 4 MB.
          </p>
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="doc-title">Title (optional)</Label>
          <Input
            id="doc-title"
            name="title"
            maxLength={200}
            placeholder="e.g. Complaints handling policy"
          />
        </div>
      </div>
      <SubmitButton className="w-fit">Upload document</SubmitButton>
    </form>
  );
}

export function DocumentRowActions({
  id,
  title,
  active,
  compact = false,
}: {
  id: string;
  title: string;
  active: boolean;
  compact?: boolean;
}) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });

  return (
    <div className="flex items-center gap-1">
      {!compact && (
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(() => setReferenceDocumentActive(id, !active))}
        >
          {active ? "Stop using" : "Use for scoring"}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        disabled={pending}
        aria-label={`Delete ${title}`}
        onClick={() => {
          if (
            confirm(`Delete "${title}"? Calls scored from now on won't use it.`)
          )
            run(() => deleteReferenceDocument(id));
        }}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
