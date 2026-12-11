import { ArrowDown, ArrowRight, ArrowUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  COACHING_STATE_LABELS,
  TREND_LABELS,
  type CoachingState,
  type Trend,
} from "@/lib/performance/ranking";

/** Small, quiet indicators shared by Agent performance, the leaderboard and agent profiles. */

export function pctText(v: number | null | undefined): string {
  return v == null
    ? "—"
    : `${v.toLocaleString("en", { maximumFractionDigits: 1 })}%`;
}

export function scoreText(v: number | null | undefined): string {
  return v == null
    ? "—"
    : v.toLocaleString("en", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
}

const TREND_STYLE: Record<Trend, { icon: typeof ArrowUp; className: string }> =
  {
    improving: { icon: ArrowUp, className: "text-pass" },
    declining: { icon: ArrowDown, className: "text-alert" },
    stable: { icon: ArrowRight, className: "text-muted-foreground" },
    unknown: { icon: Minus, className: "text-muted-foreground" },
  };

/** Improving, declining or stable, with the change in points. */
export function TrendIndicator({
  trend,
  change,
  compact = false,
  className,
}: {
  trend: Trend;
  change: number | null;
  /** Arrow and points only, for narrow columns; the word stays for screen readers and on hover. */
  compact?: boolean;
  className?: string;
}) {
  const { icon: Icon, className: tone } = TREND_STYLE[trend];
  const points =
    change != null && trend !== "unknown"
      ? `${change > 0 ? "+" : change < 0 ? "−" : "±"}${Math.abs(
          change,
        ).toLocaleString("en", { maximumFractionDigits: 1 })} pts`
      : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-sm whitespace-nowrap",
        className,
      )}
      title={compact ? TREND_LABELS[trend] : undefined}
    >
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden="true" />
      <span
        className={cn(
          compact ? "sr-only" : trend === "unknown" && "text-muted-foreground",
        )}
      >
        {TREND_LABELS[trend]}
      </span>
      {points ? (
        <span
          className={cn(
            "tabular-nums",
            compact ? "text-sm" : "text-muted-foreground text-xs",
          )}
        >
          {points}
        </span>
      ) : (
        compact && (
          <span className="text-muted-foreground" aria-hidden="true">
            —
          </span>
        )
      )}
    </span>
  );
}

const COACHING_TONE: Record<CoachingState, string> = {
  needs_coaching: "bg-review-soft text-review",
  in_coaching: "bg-brand-soft text-brand-ink",
  on_track: "bg-pass-soft text-pass",
  too_few_calls: "bg-muted text-muted-foreground",
};

/** Needs coaching, in coaching, on track or too few calls, with why when it matters. */
export function CoachingStatus({
  state,
  reasons,
  showReasons = true,
}: {
  state: CoachingState;
  reasons: string[];
  showReasons?: boolean;
}) {
  return (
    <span className="grid justify-items-start gap-0.5">
      <span
        className={cn(
          "rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
          COACHING_TONE[state],
        )}
      >
        {COACHING_STATE_LABELS[state]}
      </span>
      {showReasons && reasons.length > 0 && (
        <span className="text-muted-foreground max-w-56 text-xs leading-snug">
          {reasons.join(" · ")}
        </span>
      )}
    </span>
  );
}

/** The previous rank, with how far the agent moved since. */
export function PreviousRank({
  rank,
  previous,
}: {
  rank: number | null;
  previous: number | null;
}) {
  if (previous == null)
    return (
      <span className="text-muted-foreground text-xs" title="Not ranked then">
        Not ranked
      </span>
    );
  const moved = rank == null ? 0 : previous - rank;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      {previous}
      {moved !== 0 && (
        <span
          className={cn(
            "inline-flex items-center text-xs",
            moved > 0 ? "text-pass" : "text-alert",
          )}
        >
          {moved > 0 ? (
            <ArrowUp className="size-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3" aria-hidden="true" />
          )}
          {Math.abs(moved)}
          <span className="sr-only">
            {moved > 0 ? " places up" : " places down"}
          </span>
        </span>
      )}
    </span>
  );
}

export function initials(name: string): string {
  const parts = name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters =
    parts.length > 1
      ? `${parts[0]![0]}${parts[parts.length - 1]![0]}`
      : (parts[0]?.slice(0, 2) ?? "?");
  return letters.toUpperCase();
}

export function AgentAvatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
