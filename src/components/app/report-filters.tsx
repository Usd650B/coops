"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * An agent picker, kept in the URL so views can be shared. The reporting period is picked in
 * the top bar.
 */
export function ReportFilters({
  agents,
  agentId,
}: {
  agents?: { id: string; name: string }[];
  agentId?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const href = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) next.delete(k);
      else next.set(k, v);
    }
    const q = next.toString();
    return q ? `${pathname}?${q}` : pathname;
  };
  if (!agents?.length) return null;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        pending && "opacity-70",
      )}
      aria-busy={pending}
    >
      {agents && agents.length > 0 && (
        <select
          aria-label="Agent"
          value={agentId ?? ""}
          onChange={(e) =>
            start(() =>
              router.push(href({ agent: e.target.value || null }), {
                scroll: false,
              }),
            )
          }
          className="border-input bg-card h-9 max-w-56 rounded-md border px-2 text-sm"
        >
          <option value="">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
