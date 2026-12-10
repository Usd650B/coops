import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "upload", label: "Upload", path: "calls/upload" },
  { key: "prepare", label: "Preparation", path: "calls/prepare" },
  { key: "audit", label: "Audit", path: "calls/audit" },
] as const;

export type CallFlowStep = (typeof STEPS)[number]["key"];

/** Upload → Preparation → Audit: where the user is in the uploaded-call flow. */
export function CallFlowSteps({
  current,
  orgSlug,
  query = "",
}: {
  current: CallFlowStep;
  orgSlug: string;
  /** Carried to the step links (for example "?batch=..."), so the same calls stay in view. */
  query?: string;
}) {
  const at = STEPS.findIndex((s) => s.key === current);
  return (
    <nav aria-label="Steps">
      <ol className="flex flex-wrap items-center gap-2 text-sm">
        {STEPS.map((s, i) => {
          const done = i < at;
          const active = i === at;
          const inner = (
            <>
              <span
                className={cn(
                  "grid size-6 place-items-center rounded-full text-xs font-semibold",
                  done && "bg-pass-soft text-pass",
                  active && "bg-brand text-brand-foreground",
                  !done && !active && "bg-muted text-muted-foreground",
                )}
                aria-hidden="true"
              >
                {done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span
                className={cn(
                  active
                    ? "text-foreground font-medium"
                    : "text-muted-foreground",
                )}
              >
                {s.label}
              </span>
            </>
          );
          return (
            <li key={s.key} className="flex items-center gap-2">
              {i > 0 && (
                <span
                  className="bg-border h-px w-6 sm:w-10"
                  aria-hidden="true"
                />
              )}
              {done ? (
                <Link
                  href={`/app/${orgSlug}/${s.path}${s.key === "upload" ? "" : query}`}
                  className="hover:text-foreground flex items-center gap-2 rounded-md"
                >
                  {inner}
                </Link>
              ) : (
                <span
                  className="flex items-center gap-2"
                  aria-current={active ? "step" : undefined}
                >
                  {inner}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
