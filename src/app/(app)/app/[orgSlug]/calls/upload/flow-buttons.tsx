"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { auditCalls } from "@/app/(app)/calls-actions";
import { Button } from "@/components/ui/button";
import { pauseAutoRefresh } from "@/components/app/auto-refresh";

/** "Next: Audit" in the preparation step: starts scoring and opens the audit step. */
export function StartAuditButton({
  orgId,
  orgSlug,
  callIds,
  batchId,
}: {
  orgId: string;
  orgSlug: string;
  callIds: string[];
  batchId: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const n = callIds.length;
  return (
    <Button
      size="lg"
      className="w-full"
      disabled={pending || n === 0}
      onClick={() =>
        start(async () => {
          // The preparation page refreshes itself while calls prepare; keep that from
          // cancelling the audit request and the move to the audit step.
          pauseAutoRefresh();
          const res = await auditCalls({ orgId, callIds });
          if (!res.ok) {
            pauseAutoRefresh(0);
            toast.error(res.message);
            return;
          }
          toast.success(res.message);
          router.push(
            `/app/${orgSlug}/calls/upload?step=audit&${
              batchId ? `batch=${batchId}` : `ids=${callIds.join(",")}`
            }`,
          );
        })
      }
    >
      {pending
        ? "Starting the audit…"
        : n === 0
          ? "Next: Audit"
          : `Next: Audit ${n === 1 ? "this call" : `${n} calls`}`}
      <ArrowRight />
    </Button>
  );
}
