"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setAlertStatus } from "@/app/(app)/alerts-actions";
import type { AlertStatus } from "@/lib/supabase/database.types";

export function AlertActions({ id, status }: { id: string; status: AlertStatus }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (next: AlertStatus) =>
    start(async () => {
      const res = await setAlertStatus(id, next);
      if (!res.ok) toast.error(res.message);
      router.refresh();
    });
  if (status === "resolved")
    return (
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run("open")}>
        Reopen
      </Button>
    );
  return (
    <div className="flex justify-end gap-2">
      {status === "open" && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run("acknowledged")}>
          Acknowledge
        </Button>
      )}
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run("resolved")}>
        Resolve
      </Button>
    </div>
  );
}
