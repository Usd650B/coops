import Link from "next/link";
import { Check, ClipboardCheck, FileAudio, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    key: "upload",
    label: "Uploading",
    hint: "Recordings go to encrypted storage",
    icon: UploadCloud,
  },
  {
    key: "prepare",
    label: "Preparation",
    hint: "Transcribed, speakers separated",
    icon: FileAudio,
  },
  {
    key: "audit",
    label: "Scoring & analysis",
    hint: "Audited against your scorecard",
    icon: ClipboardCheck,
  },
] as const;

export type CallFlowStep = (typeof STEPS)[number]["key"];

/**
 * Uploading → Preparation → Scoring & analysis: the three stages of the audit pipeline, as a
 * segmented track. Finished stages link back; the current one is marked as the step.
 */
export function CallFlowSteps({
  current,
  orgSlug,
  query = "",
}: {
  current: CallFlowStep;
  orgSlug: string;
  /** Carried to the step links (for example "batch=..."), so the same calls stay in view. */
  query?: string;
}) {
  const at = STEPS.findIndex((s) => s.key === current);
  const hrefOf = (key: CallFlowStep) =>
    key === "upload"
      ? `/app/${orgSlug}/calls/upload`
      : `/app/${orgSlug}/calls/upload?step=${key}${query ? `&${query}` : ""}`;
  return (
    <nav aria-label="Audit pipeline steps">
      <ol className="bg-card grid grid-cols-3 overflow-hidden rounded-xl border">
        {STEPS.map((s, i) => {
          const done = i < at;
          const active = i === at;
          const Icon = s.icon;
          const inner = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 top-0 h-[3px]",
                  done && "bg-pass",
                  active && "bg-brand",
                  !done && !active && "bg-muted",
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg",
                  done && "bg-pass-soft text-pass",
                  active && "bg-brand text-brand-foreground",
                  !done && !active && "bg-muted text-muted-foreground",
                )}
              >
                {done ? (
                  <Check className="size-4" />
                ) : (
                  <Icon className="size-4" />
                )}
              </span>
              <span className="grid min-w-0 gap-0.5">
                <span className="text-muted-foreground text-[0.6875rem] tabular-nums">
                  Step {i + 1}
                  {done ? ", done" : ""}
                </span>
                <span
                  className={cn(
                    "text-[0.8125rem] leading-snug sm:truncate sm:text-sm",
                    active ? "text-foreground font-medium" : "text-foreground",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {s.label}
                </span>
                <span className="text-muted-foreground hidden truncate text-xs lg:block">
                  {s.hint}
                </span>
              </span>
            </>
          );
          const cls =
            "relative flex h-full flex-col items-start gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3.5";
          return (
            <li
              key={s.key}
              className={cn(
                "min-w-0 border-l first:border-l-0",
                active && "bg-brand-soft/35",
              )}
            >
              {done ? (
                <Link
                  href={hrefOf(s.key)}
                  className={cn(
                    cls,
                    "hover:bg-muted/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                  )}
                >
                  {inner}
                </Link>
              ) : (
                <span
                  className={cls}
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
