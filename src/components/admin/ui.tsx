import { cn } from "@/lib/utils";
import type { SubscriptionStatus } from "@/lib/supabase/database.types";
import { COUNTRIES, VOLUME_BANDS } from "@/lib/validation/org";

/** The title block at the top of every admin page. */
export function AdminHeader({
  title,
  description,
  actions,
  back,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** A small link above the title, back to the list a detail page came from. */
  back?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="grid min-w-0 gap-1.5">
        {back}
        <h1 className="font-serif text-[2rem] leading-[1.1] tracking-[-0.035em]">
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground prose-measure text-[0.9375rem]">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

export type PillTone = "pass" | "review" | "alert" | "brand" | "neutral";

const TONES: Record<PillTone, string> = {
  pass: "bg-pass/10 text-pass",
  review: "bg-review/12 text-review",
  alert: "bg-alert/10 text-alert",
  brand: "bg-brand-soft text-brand-ink",
  neutral: "bg-muted text-muted-foreground",
};

/** A short status word with a coloured dot, for table cells and headers. */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: PillTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export const PLAN_TONE: Record<SubscriptionStatus, PillTone> = {
  pilot: "brand",
  active: "pass",
  past_due: "review",
  suspended: "alert",
};

/** Label and value pairs laid out in a grid, with "Not given" for blanks. */
export function FactGrid({
  facts,
  className,
}: {
  facts: [label: string, value: React.ReactNode | null][];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-1 gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {facts.map(([label, value]) => (
        <div key={label} className="grid min-w-0 gap-0.5">
          <dt className="text-muted-foreground">{label}</dt>
          <dd
            className={cn(
              "break-words",
              value == null && "text-muted-foreground",
            )}
          >
            {value ?? "Not given"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Nairobi",
});
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});

export const adminDate = (iso: string) => dateFmt.format(new Date(iso));
export const adminDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

/** "3 days ago", "today": how long ago something happened, in whole days. */
export function daysAgo(iso: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return adminDate(iso);
}

export const countryName = (c: string) =>
  COUNTRIES.find((x) => x.value === c)?.label ?? c;

/** The call-volume band a workspace picked, such as "1,000 – 10,000". */
export const volumeLabel = (n: number) =>
  VOLUME_BANDS.find((b) => Number(b.value) === n)?.label ??
  `${n.toLocaleString("en")} a month`;
