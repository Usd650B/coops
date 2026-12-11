"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { reviewFinding } from "@/app/(app)/compliance-actions";
import { STATUS_LABELS, type ReviewVerdict } from "@/lib/compliance/findings";
import type {
  ComplianceStatus,
  FindingReview as Review,
} from "@/lib/supabase/database.types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const VERDICTS: { value: ReviewVerdict; label: string; hint: string }[] = [
  {
    value: "fail",
    label: "Breach",
    hint: "The agent broke the rule. It counts against compliance.",
  },
  {
    value: "pass",
    label: "No breach",
    hint: "The agent followed the rule.",
  },
  {
    value: "not_applicable",
    label: "Doesn't apply to this call",
    hint: "For example, the call never reached that point.",
  },
];

/**
 * A reviewer's verdict on one rule for one call. The AI's result stays in the record; the
 * verdict is what reports count from now on.
 */
export function FindingReview({
  findingId,
  ruleTitle,
  aiStatus,
  reviewedStatus,
  reviewStatus,
  quiet = false,
}: {
  findingId: string;
  ruleTitle: string;
  aiStatus: ComplianceStatus;
  reviewedStatus: ComplianceStatus | null;
  reviewStatus: Review | null;
  /** A plain button, for results nobody has to decide on. */
  quiet?: boolean;
}) {
  const router = useRouter();
  const current = reviewedStatus ?? aiStatus;
  const initial: ReviewVerdict | null =
    current === "unclear" ? null : (current as ReviewVerdict);
  const [open, setOpen] = useState(false);
  const [verdict, setVerdict] = useState<ReviewVerdict | null>(initial);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reviewed = reviewStatus !== null && reviewStatus !== "open";
  const needsReason = verdict !== null && verdict !== aiStatus;

  function submit() {
    if (!verdict) return;
    setError(null);
    start(async () => {
      const res = await reviewFinding(findingId, verdict, note);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      toast.success(res.message ?? "Saved.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setVerdict(initial);
          setNote("");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={reviewed || quiet ? "outline" : "default"}>
          {reviewed ? "Change decision" : "Review"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{ruleTitle}</DialogTitle>
          <DialogDescription>
            The AI&apos;s result:{" "}
            <span className="text-foreground font-medium">
              {STATUS_LABELS[aiStatus]}
            </span>
            . Listen to the call, then record what you heard. The AI&apos;s
            result stays in the record next to your decision.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="sr-only">Your decision</legend>
          {VERDICTS.map((v) => (
            <label
              key={v.value}
              className="has-[:checked]:border-foreground/40 has-[:checked]:bg-muted/50 flex cursor-pointer gap-3 rounded-md border p-3"
            >
              <input
                type="radio"
                name={`verdict-${findingId}`}
                value={v.value}
                checked={verdict === v.value}
                onChange={() => setVerdict(v.value)}
                className="accent-foreground mt-0.5"
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">
                  {v.label}
                  {v.value === aiStatus && (
                    <span className="text-muted-foreground font-normal">
                      {" "}
                      · agrees with the AI
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">{v.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="grid gap-2">
          <Label htmlFor={`note-${findingId}`}>
            {needsReason ? "Why" : "Note (optional)"}
          </Label>
          <Textarea
            id={`note-${findingId}`}
            value={note}
            maxLength={1000}
            rows={3}
            placeholder={
              needsReason
                ? "What the recording shows, so the decision can be checked later."
                : ""
            }
            onChange={(e) => setNote(e.target.value)}
          />
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              pending || !verdict || (needsReason && note.trim().length < 5)
            }
          >
            {pending ? "Saving…" : "Save decision"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
