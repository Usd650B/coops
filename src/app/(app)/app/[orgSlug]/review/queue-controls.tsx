"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { assignReview, setReviewSample } from "@/app/(app)/reviews-actions";

export function AssignSelect({
  callId,
  assignee,
  reviewers,
}: {
  callId: string;
  assignee: string | null;
  reviewers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Assign to"
      value={assignee ?? ""}
      disabled={pending}
      onChange={(e) =>
        start(async () => {
          const res = await assignReview(callId, e.target.value || null);
          if (!res.ok) toast.error(res.message);
          router.refresh();
        })
      }
      className="border-input bg-card h-8 max-w-40 rounded-md border px-2 text-xs"
    >
      <option value="">Anyone</option>
      {reviewers.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
}

export function SampleRateForm({
  orgId,
  pct,
}: {
  orgId: string;
  pct: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(pct));
  const [pending, start] = useTransition();
  const n = Number(value);
  const valid = value !== "" && Number.isInteger(n) && n >= 0 && n <= 100;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await setReviewSample(orgId, n);
          if (res.ok) toast.success(res.message);
          else toast.error(res.message);
          router.refresh();
        });
      }}
    >
      <label className="grid gap-1 text-xs">
        <span className="text-muted-foreground">Spot-check share</span>
        <span className="flex items-center gap-1.5">
          <Input
            type="number"
            min={0}
            max={100}
            step={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-8 w-20"
          />
          % of scored calls
        </span>
      </label>
      <Button
        size="sm"
        variant="outline"
        disabled={pending || !valid || n === pct}
      >
        Save
      </Button>
    </form>
  );
}
