import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "organization", label: "Organization" },
  { key: "invite", label: "Invite team" },
  { key: "scorecard", label: "Scorecard" },
  { key: "calls", label: "First calls" },
] as const;

export type OnboardingStepKey = (typeof STEPS)[number]["key"];

export function OnboardingSteps({ current }: { current: OnboardingStepKey }) {
  const currentIndex = STEPS.findIndex((s) => s.key === current);
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Setup progress">
      {STEPS.map((step, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        return (
          <li key={step.key} className="flex flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border font-mono text-xs",
                done && "bg-pass border-pass text-white",
                active && "border-foreground bg-foreground text-background",
                !done && !active && "text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span className={cn("hidden sm:inline", !active && "text-muted-foreground")}>{step.label}</span>
            {i < STEPS.length - 1 && <span className="bg-border h-px flex-1" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
