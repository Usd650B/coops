"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, LockOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteCalibrationSession,
  setCalibrationStatus,
} from "@/app/(app)/calibration-actions";

export function SessionActions({
  sessionId,
  status,
  listHref,
}: {
  sessionId: string;
  status: "open" | "closed";
  listHref: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      <Button
        variant={status === "open" ? "default" : "outline"}
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setCalibrationStatus(
              sessionId,
              status === "open" ? "closed" : "open",
            );
            if (res.ok) toast.success(res.message);
            else toast.error(res.message);
            router.refresh();
          })
        }
      >
        {status === "open" ? <Lock /> : <LockOpen />}
        {status === "open" ? "Close and show results" : "Reopen"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (
            !window.confirm(
              "Delete this session and everyone's calibration scores in it? This can't be undone.",
            )
          )
            return;
          start(async () => {
            const res = await deleteCalibrationSession(sessionId);
            if (res.ok) {
              toast.success(res.message);
              router.push(listHref);
            } else toast.error(res.message);
          });
        }}
      >
        <Trash2 /> Delete
      </Button>
    </div>
  );
}
