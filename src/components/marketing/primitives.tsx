import { cn } from "@/lib/utils";

/** Shared content width for the public site. */
export const WRAP = "mx-auto w-full max-w-[1240px] px-5 sm:px-8";

/**
 * A band of the public site. `tone="dark"` scopes the dark tokens to the band (ink background),
 * `tone="paper"` sets it on the warmer surface with hairlines above and below.
 */
export function Section({
  id,
  tone = "light",
  className,
  children,
  labelledBy,
  deferRender = true,
}: {
  id?: string;
  tone?: "light" | "dark" | "paper";
  className?: string;
  children: React.ReactNode;
  labelledBy?: string;
  /** Skip style/layout/paint until near the viewport (content-visibility). Off for above-the-fold. */
  deferRender?: boolean;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "relative scroll-mt-16 py-24 sm:py-32",
        deferRender &&
          "[contain-intrinsic-size:auto_900px] [content-visibility:auto]",
        tone === "dark" && "dark bg-background text-foreground",
        tone === "paper" && "bg-surface border-y",
        className,
      )}
    >
      <div className={WRAP}>{children}</div>
    </section>
  );
}

/** A short line that names what a section is about, above its title. Sentence case. */
export function Eyebrow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-brand-ink mb-4 text-sm font-medium", className)}>
      {children}
    </p>
  );
}

export function SectionTitle({
  id,
  children,
  className,
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      id={id}
      className={cn(
        "max-w-[20ch] font-serif text-[length:var(--text-h2)] leading-[1.04] font-normal tracking-[-0.035em] text-balance",
        className,
      )}
    >
      {children}
    </h2>
  );
}

export function Lead({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "text-muted-foreground mt-5 max-w-[58ch] text-[length:var(--text-lead)] text-pretty",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Dashed box shown only in development where real CMS content will go. */
export function DevPlaceholder({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  if (process.env.NODE_ENV !== "development") return null;
  return (
    <div
      className="border-review/60 bg-review-soft text-review rounded-xl border-2 border-dashed p-6 text-sm"
      role="note"
    >
      <span className="bg-review mb-2 inline-block rounded px-1.5 py-0.5 text-xs text-white">
        {label}
      </span>
      <p>{children}</p>
    </div>
  );
}
