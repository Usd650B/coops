"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  setDefaultScorecard,
  setScorecardArchived,
} from "@/app/(app)/scorecards-actions";

export function ScorecardRowActions({
  orgId,
  id,
  isDefault,
  archived,
}: {
  orgId: string;
  id: string;
  isDefault: boolean;
  archived: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; message?: string }>) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong.");
      else if (res.message) toast.success(res.message);
      router.refresh();
    });
  }

  if (archived)
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => setScorecardArchived(orgId, id, false))}
      >
        Restore
      </Button>
    );
  return (
    <div className="flex gap-2">
      {!isDefault && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => setDefaultScorecard(orgId, id))}
        >
          Make default
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => {
          if (
            isDefault &&
            !confirm(
              "This is the default scorecard. New calls won't be graded until you choose another default. Archive it?",
            )
          )
            return;
          run(() => setScorecardArchived(orgId, id, true));
        }}
      >
        Archive
      </Button>
    </div>
  );
}
