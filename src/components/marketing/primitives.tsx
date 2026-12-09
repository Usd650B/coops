import { cn } from "@/lib/utils";

/** Shared content width for the landing page: wide, app-like, with roomy gutters. */
export const WRAP = "mx-auto w-full max-w-[1440px] px-5 sm:px-8 xl:px-12";

/**
 * Landing-page section. `tone="dark"` scopes the dark theme tokens to the section, so the
 * page alternates light/dark for rhythm and still flips correctly in full dark mode.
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
        "relative scroll-mt-14 py-20 sm:py-28",
        deferRender &&
          "[contain-intrinsic-size:auto_900px] [content-visibility:auto]",
        tone === "dark" && "dark bg-background text-foreground",
        tone === "paper" && "bg-surface border-y",
        className,
      )}
    >
      {tone === "dark" && (
        // A soft lime glow and fine grid give the dark bands depth.
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_0%,rgba(216,246,121,0.11),transparent_70%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)] bg-[size:56px_56px]" />
        </div>
      )}
      <div className={cn(WRAP, "relative")}>{children}</div>
    </section>
  );
}

export function Eyebrow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "text-muted-foreground mb-4 flex items-center gap-2.5 font-mono text-xs tracking-[0.18em] uppercase",
        className,
      )}
    >
      <span
        className="bg-brand size-2 shrink-0 rounded-[2px] ring-1 ring-black/10"
        aria-hidden="true"
      />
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
        "max-w-[22ch] font-serif text-[length:var(--text-h2)] leading-[1.06] tracking-[-0.01em] text-balance",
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
        "text-muted-foreground prose-measure mt-5 text-[length:var(--text-lead)] text-pretty",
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
      <span className="bg-review mb-2 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-white uppercase">
        {label}
      </span>
      <p>{children}</p>
    </div>
  );
}
