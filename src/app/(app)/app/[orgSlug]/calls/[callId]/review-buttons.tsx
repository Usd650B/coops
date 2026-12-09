"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardPen, ListPlus, ListX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dismissReview, sendToReview } from "@/app/(app)/reviews-actions";

/** Reviewer actions under a call's score: review it, queue it, or take it out of the queue. */
export function ReviewButtons({
  orgSlug,
  callId,
  queued,
  dismissable,
}: {
  orgSlug: string;
  callId: string;
  /** Labels of the reasons the call is in the queue; empty when it isn't. */
  queued: string[];
  /** Whether any open item can be dismissed (disputes can't: they need a decision). */
  dismissable: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message ?? "Done.");
      else toast.error(res.message ?? "Something went wrong.");
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" asChild>
        <Link href={`/app/${orgSlug}/calls/${callId}?review=1`}>
          <ClipboardPen /> Review this score
        </Link>
      </Button>
      {queued.length === 0 ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => sendToReview(callId, null))}
        >
          <ListPlus /> Add to review queue
        </Button>
      ) : (
        <>
          <span className="text-muted-foreground text-xs">
            In the review queue: {queued.join(", ")}
          </span>
          {dismissable && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => dismissReview(callId))}
            >
              <ListX /> No review needed
            </Button>
          )}
        </>
      )}
    </div>
  );
}
