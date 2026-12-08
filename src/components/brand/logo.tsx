import { cn } from "@/lib/utils";

export function Logo({ className, mark = false }: { className?: string; mark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="currentColor" className="text-foreground" />
        {/* Waveform bars resolving into a check: every call, scored. */}
        <g fill="var(--accent-brand)">
          <rect x="7" y="13" width="2.5" height="6" rx="1.25" />
          <rect x="11.5" y="9" width="2.5" height="14" rx="1.25" />
        </g>
        <path d="M16 17.5l3 3 6.5-8" stroke="var(--background)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!mark && <span className="text-lg">Coops</span>}
    </span>
  );
}
