"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCheck } from "lucide-react";
import { approveScore } from "@/app/(app)/reviews-actions";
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

/**
 * Approves the AI's evaluation as it stands. The reviewer's name and the time are recorded;
 * the AI's score stays on record next to the approval.
 */
export function ApproveButton({
  callId,
  evaluationId,
  pct,
}: {
  callId: string;
  evaluationId: string;
  pct: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <CheckCheck /> Approve evaluation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <ApproveBody
          callId={callId}
          evaluationId={evaluationId}
          pct={pct}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ApproveBody({
  callId,
  evaluationId,
  pct,
  onDone,
}: {
  callId: string;
  evaluationId: string;
  pct: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Approve this evaluation?</DialogTitle>
        <DialogDescription>
          The score stays at {pct} with every verdict as the AI gave it, now
          marked as checked by you, with the time. The AI&apos;s result is kept
          on record, and the call can still be reviewed again later.
        </DialogDescription>
      </DialogHeader>
      <p className="text-muted-foreground text-sm">
        To change a verdict instead, choose Review evaluation: every change
        needs a reason.
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await approveScore(callId, evaluationId);
              if (!res.ok) {
                toast.error(res.message);
                return;
              }
              toast.success(res.message ?? "Evaluation approved.");
              onDone();
              router.refresh();
            })
          }
        >
          {pending ? "Approving…" : "Approve"}
        </Button>
      </DialogFooter>
    </>
  );
}
