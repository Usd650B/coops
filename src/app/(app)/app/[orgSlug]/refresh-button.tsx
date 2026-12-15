"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Reloads the page's server data without a full navigation. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => start(() => router.refresh())}
      disabled={pending}
      aria-label="Refresh"
    >
      <RefreshCw className={cn(pending && "animate-spin")} />
      <span className="hidden sm:inline">Refresh</span>
    </Button>
  );
}
