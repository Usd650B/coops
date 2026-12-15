import { FileAudio } from "lucide-react";
import { cn } from "@/lib/utils";

/** A card in the pipeline's side rail; sticks below the top bar on wide screens. */
export function RailCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn("bg-card grid gap-4 rounded-xl border p-4", className)}
    >
      <h2 className="text-[0.9375rem] font-medium">{title}</h2>
      {children}
    </section>
  );
}

/** A labelled share of a whole, as a thin bar. */
export function Meter({
  label,
  value,
  total,
  tone = "brand",
}: {
  label: string;
  value: number;
  total: number;
  tone?: "brand" | "pass";
}) {
  const pct = total > 0 ? Math.round((100 * value) / total) : 0;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">
          {value} of {total}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
        className="bg-muted h-2 overflow-hidden rounded-full"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
            tone === "pass" ? "bg-pass" : "bg-brand",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** Small counts in a 2-column grid: what is where in the step. */
export function RailStats({
  items,
}: {
  items: { label: string; value: React.ReactNode; tone?: string }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {items.map((it) => (
        <div key={it.label} className="bg-muted/50 rounded-lg px-3 py-2.5">
          <dt className="text-muted-foreground text-xs">{it.label}</dt>
          <dd
            className={cn(
              "mt-0.5 font-serif text-2xl leading-none tracking-[-0.03em] tabular-nums",
              it.tone,
            )}
          >
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The file name and who/how long, with a file badge, at the head of a call row. */
export function FileHead({
  name,
  meta,
  tone = "muted",
}: {
  name: string;
  meta: string;
  tone?: "muted" | "pass" | "alert" | "brand";
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg",
          tone === "muted" && "bg-muted text-muted-foreground",
          tone === "pass" && "bg-pass-soft text-pass",
          tone === "alert" && "bg-alert-soft text-alert",
          tone === "brand" && "bg-brand-soft text-brand-ink",
        )}
      >
        <FileAudio className="size-4" />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <p className="truncate text-sm font-medium" title={name}>
          {name}
        </p>
        <p className="text-muted-foreground truncate text-xs">{meta}</p>
      </div>
    </div>
  );
}

/** The step's two columns: the calls, and a rail that sits first on phones. */
export function StepLayout({
  main,
  rail,
}: {
  main: React.ReactNode;
  rail: React.ReactNode;
}) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <aside className="grid gap-4 lg:sticky lg:top-20 lg:order-2">
        {rail}
      </aside>
      <div className="grid min-w-0 gap-4 lg:order-1">{main}</div>
    </div>
  );
}
