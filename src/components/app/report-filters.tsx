"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { PERIODS, type PeriodKey } from "@/lib/analytics/period";
import { cn } from "@/lib/utils";

/** Period tabs and an optional agent picker, kept in the URL so views can be shared. */
export function ReportFilters({
  period,
  agents,
  agentId,
}: {
  period: PeriodKey;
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
  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", pending && "opacity-70")}
      aria-busy={pending}
    >
      <nav aria-label="Period" className="bg-muted flex w-fit gap-1 rounded-lg p-1">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={href({ p: p.key === "30d" ? null : p.key })}
            aria-current={p.key === period ? "page" : undefined}
            scroll={false}
            className={cn(
              "rounded-md px-3 py-1 text-sm whitespace-nowrap",
              p.key === period
                ? "bg-card text-foreground font-medium shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      {agents && agents.length > 0 && (
        <select
          aria-label="Agent"
          value={agentId ?? ""}
          onChange={(e) =>
            start(() => router.push(href({ agent: e.target.value || null }), { scroll: false }))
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
