import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Plain, dense tables for records: a bordered frame, a quiet header and row dividers. Server
 * and client components can both use them.
 */
export function Table({
  children,
  className,
  label,
  bare = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** Read out by screen readers as the table's name. */
  label?: string;
  /** No frame of its own, for a table inside a card that already has one. */
  bare?: boolean;
}) {
  return (
    <div
      className={cn(
        // Relative, so hidden labels (sr-only, absolutely positioned) stay inside the scroll area.
        "relative overflow-x-auto",
        !bare && "bg-card rounded-lg border",
        className,
      )}
    >
      <table className="w-full text-sm" aria-label={label}>
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-muted/40 text-muted-foreground border-b text-left text-xs">
      {children}
    </thead>
  );
}

export function TH({
  children,
  className,
  align,
  ...props
}: React.ComponentProps<"th"> & { align?: "right" | "center" }) {
  return (
    <th
      scope="col"
      className={cn(
        "px-3 py-2.5 font-medium whitespace-nowrap first:pl-4 last:pr-4",
        align === "right" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

/** A column header that sorts the table: a link to the same view sorted by this column. */
export function SortTH({
  label,
  active,
  dir,
  href,
  align,
}: {
  label: string;
  /** The table is sorted by this column now. */
  active: boolean;
  dir: "asc" | "desc";
  /** The view sorted by this column (flipping the direction when it is already active). */
  href: string;
  align?: "right";
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TH
      align={align}
      aria-sort={
        active ? (dir === "asc" ? "ascending" : "descending") : undefined
      }
    >
      <Link
        href={href}
        scroll={false}
        className={cn(
          "hover:text-foreground inline-flex items-center gap-1",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon
          className={cn("size-3", !active && "opacity-40")}
          aria-hidden="true"
        />
      </Link>
    </TH>
  );
}

export function TBody({ children }: { children: React.ReactNode }) {
  return <tbody className="divide-y">{children}</tbody>;
}

export function TR({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      className={cn("hover:bg-muted/30 transition-colors", className)}
      {...props}
    />
  );
}

export function TD({
  className,
  align,
  ...props
}: React.ComponentProps<"td"> & { align?: "right" | "center" }) {
  return (
    <td
      className={cn(
        "px-3 py-3 align-middle first:pl-4 last:pr-4",
        align === "right" && "text-right tabular-nums",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    />
  );
}
