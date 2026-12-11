"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Upload } from "lucide-react";
import {
  uploadScorecard,
  type UploadScorecardResult,
} from "@/app/(app)/scorecards-actions";
import { FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPT =
  ".xlsx,.csv,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";

/** Upload a scorecard as a spreadsheet or PDF, then open it to check what was read. */
export function UploadScorecardDialog({
  orgId,
  orgSlug,
  hasScorecards,
  variant = "outline",
}: {
  orgId: string;
  orgSlug: string;
  hasScorecards: boolean;
  variant?: "outline" | "default";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant}>
          <Upload aria-hidden /> Upload scorecard
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload a scorecard</DialogTitle>
          <DialogDescription>
            Any layout works: sections, criteria, points and critical items are
            read from the file. You can check and change everything before calls
            are scored.
          </DialogDescription>
        </DialogHeader>
        <UploadScorecardForm
          orgId={orgId}
          orgSlug={orgSlug}
          replacing={hasScorecards}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function UploadScorecardForm({
  orgId,
  orgSlug,
  replacing,
  onDone,
}: {
  orgId: string;
  orgSlug: string;
  replacing: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, action] = useActionState<UploadScorecardResult, FormData>(
    uploadScorecard,
    undefined,
  );

  // Each result is handled once, even when the dialog re-renders while it closes.
  const handled = useRef<UploadScorecardResult>(undefined);
  useEffect(() => {
    if (!state?.ok || handled.current === state) return;
    handled.current = state;
    toast.success(state.message);
    onDone();
    if (state.id) router.push(`/app/${orgSlug}/scorecards/${state.id}`);
  }, [state, onDone, orgSlug, router]);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="orgId" value={orgId} />
      {state && !state.ok && <FormMessage message={state.message} />}
      <div className="grid gap-2">
        <Label htmlFor="scorecard-file">Scorecard file</Label>
        <Input
          id="scorecard-file"
          name="file"
          type="file"
          accept={ACCEPT}
          required
        />
        <p className="text-muted-foreground text-xs">
          Excel (.xlsx), CSV or PDF, up to 4 MB.
          {replacing
            ? " The uploaded scorecard becomes the default for calls no other scorecard covers."
            : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href="/templates/coops-scorecard-template.csv"
          download
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
        >
          <Download className="size-4" aria-hidden="true" />
          Template spreadsheet
        </a>
        <SubmitButton className="w-fit">Upload and read</SubmitButton>
      </div>
    </form>
  );
}
