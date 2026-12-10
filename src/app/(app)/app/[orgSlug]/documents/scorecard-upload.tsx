"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import {
  uploadScorecard,
  type UploadScorecardResult,
} from "@/app/(app)/scorecards-actions";
import { FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPT =
  ".xlsx,.csv,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";

export function UploadScorecardForm({
  orgId,
  replacing,
}: {
  orgId: string;
  replacing: boolean;
}) {
  const [state, action] = useActionState<UploadScorecardResult, FormData>(
    uploadScorecard,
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
    <form ref={formRef} action={action} className="grid gap-3">
      <input type="hidden" name="orgId" value={orgId} />
      {state && !state.ok && <FormMessage message={state.message} />}
      <div className="grid gap-2">
        <Label htmlFor="scorecard-file">
          {replacing ? "Upload a new scorecard" : "Your scorecard file"}
        </Label>
        <Input
          id="scorecard-file"
          name="file"
          type="file"
          accept={ACCEPT}
          required
        />
        <p className="text-muted-foreground text-xs">
          Excel (.xlsx), CSV or PDF, up to 4 MB. Any layout works: the AI reads
          your sections, checks, points and critical items.
          {replacing
            ? " The new scorecard replaces the current one for calls scored from now on."
            : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton className="w-fit">
          {replacing ? "Upload and replace" : "Upload scorecard"}
        </SubmitButton>
        <a
          href="/templates/coops-scorecard-template.csv"
          download
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
        >
          <Download className="size-4" aria-hidden="true" />
          Download a template spreadsheet
        </a>
      </div>
    </form>
  );
}
