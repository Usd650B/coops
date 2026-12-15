import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A strip of headline cards: label and a small icon at the top, the figure, an optional change
 * against the previous period and a one-line hint. A card can open the records behind it (href)
 * or act on the page (onClick, client components only).
 */
export function KpiStrip({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

export type Delta = {
  value: number | null;
  /** "pts" for percentages, "s" for seconds, "" for counts. */
  unit: "pts" | "s" | "";
  good: "up" | "down";
};

export function KpiCard({
  label,
  value,
  icon: Icon,
  hint,
  delta,
  previousLabel = "previous period",
  href,
  onClick,
  active,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  hint?: React.ReactNode;
  delta?: Delta;
  previousLabel?: string;
  href?: string;
  onClick?: () => void;
  /** Marks the card whose filter is applied below. */
  active?: boolean;
  tone?: "alert" | "review" | "pass";
}) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-muted-foreground text-[0.8125rem] leading-tight">
          {label}
        </span>
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg",
            tone === "alert"
              ? "bg-alert-soft text-alert"
              : tone === "review"
                ? "bg-review-soft text-review"
                : tone === "pass"
                  ? "bg-pass-soft text-pass"
                  : "bg-brand-soft text-brand-ink",
          )}
        >
          <Icon className="size-3.5" />
        </span>
      </span>
      <span title={value} className="mt-2.5 block truncate font-serif text-[clamp(1.75rem,2.4vw,2.25rem)] leading-[1.15] tracking-[-0.035em] tabular-nums">
        {value}
      </span>
      <span className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
        {delta && <DeltaPill delta={delta} previousLabel={previousLabel} />}
        {hint && <span className="text-muted-foreground">{hint}</span>}
      </span>
    </>
  );
  const cls = cn(
    "bg-card relative flex min-w-0 flex-col rounded-xl border p-4 text-left transition-colors",
    (href || onClick) &&
      "hover:border-foreground/25 focus-visible:ring-ring/50 outline-none focus-visible:ring-2",
    active && "border-brand ring-brand/20 ring-2",
  );
  if (href)
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        className={cls}
        aria-pressed={active}
      >
        {body}
      </button>
    );
  return <div className={cls}>{body}</div>;
}

function DeltaPill({
  delta,
  previousLabel,
}: {
  delta: Delta;
  previousLabel: string;
}) {
  if (delta.value == null || delta.value === 0)
    return (
      <span className="text-muted-foreground">
        {delta.value == null
          ? "No earlier data"
          : `No change vs ${previousLabel}`}
      </span>
    );
  const up = delta.value > 0;
  const good = up === (delta.good === "up");
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const amount = Math.abs(delta.value).toLocaleString("en", {
    maximumFractionDigits: 1,
  });
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium tabular-nums",
        good ? "bg-pass-soft text-pass" : "bg-alert-soft text-alert",
      )}
      title={`${up ? "Up" : "Down"} ${amount}${delta.unit ? ` ${delta.unit}` : ""} vs ${previousLabel}`}
    >
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">{up ? "Up" : "Down"}</span>
      {amount}
      {delta.unit === "pts" ? " pts" : delta.unit === "s" ? "s" : ""}
    </span>
  );
}
