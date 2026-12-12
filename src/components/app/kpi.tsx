import { Children } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Headline numbers, as one band of cells split by hairlines. Each cell can open the records
 * behind it, and can compare the value with the previous period: green when it moved the
 * right way, red when it moved the wrong way.
 */
export function KpiGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const n = Children.count(children);
  return (
    // Cells draw their own right and bottom hairlines; the frame clips the outer ones.
    <div className={cn("bg-card overflow-hidden rounded-xl border", className)}>
      <dl
        className={cn(
          "-mr-px -mb-px grid grid-cols-2",
          n === 3 && "sm:grid-cols-3",
          n === 4 && "lg:grid-cols-4",
          n >= 5 && "md:grid-cols-3 xl:grid-cols-5",
        )}
      >
        {children}
      </dl>
    </div>
  );
}

export type KpiChange = {
  /** The difference from the previous period, in the value's own unit. */
  value: number | null;
  /** "pts" for percentages, "" for counts. */
  unit: "pts" | "";
  /** Which direction is good news. */
  good: "up" | "down";
};

export function Kpi({
  label,
  value,
  caption,
  change,
  previousLabel = "previous period",
  href,
  tone,
}: {
  label: string;
  value: string;
  /** A short line under the value, such as "of 124 audited calls". */
  caption?: React.ReactNode;
  change?: KpiChange;
  previousLabel?: string;
  href?: string;
  /** Colour the value: alert for numbers that need attention now. */
  tone?: "alert" | "review";
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col border-r border-b px-5 py-4",
        href &&
          "hover:bg-muted/40 has-[a:focus-visible]:ring-ring/50 transition-colors has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset",
      )}
    >
      <dt className="text-muted-foreground text-sm leading-tight">
        {href ? (
          // The link covers the whole tile, so the tile opens the records behind the number.
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0"
          >
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd
        className={cn(
          "mt-2 font-serif text-[2.5rem] leading-none font-normal tracking-[-0.04em] tabular-nums",
          tone === "alert" && "text-alert",
          tone === "review" && "text-review",
        )}
      >
        {value}
      </dd>
      {change !== undefined && (
        <dd className="mt-3">
          <ChangeLine change={change} previousLabel={previousLabel} />
        </dd>
      )}
      {caption && (
        <dd className="text-muted-foreground mt-1 text-xs">{caption}</dd>
      )}
    </div>
  );
}

function ChangeLine({
  change,
  previousLabel,
}: {
  change: KpiChange;
  previousLabel: string;
}) {
  if (change.value == null)
    return (
      <span className="text-muted-foreground block text-xs">
        No data for the {previousLabel}
      </span>
    );
  if (change.value === 0)
    return (
      <span className="text-muted-foreground block text-xs">
        No change from the {previousLabel}
      </span>
    );
  const up = change.value > 0;
  const good = up === (change.good === "up");
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const amount = Math.abs(change.value).toLocaleString("en", {
    maximumFractionDigits: 1,
  });
  return (
    <span className="flex flex-wrap items-center gap-x-1 text-xs">
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-0.5 font-medium whitespace-nowrap tabular-nums",
          good ? "text-pass" : "text-alert",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        <span className="sr-only">{up ? "Up" : "Down"}</span>
        {amount}
        {change.unit === "pts" ? " pts" : ""}
      </span>
      <span className="text-muted-foreground">vs {previousLabel}</span>
    </span>
  );
}

/** "82.4%" or an em dash when there is nothing to show. */
export function pct(v: number | null | undefined): string {
  return v == null
    ? "—"
    : `${v.toLocaleString("en", { maximumFractionDigits: 1 })}%`;
}

export function count(v: number | null | undefined): string {
  return v == null ? "—" : v.toLocaleString("en");
}
