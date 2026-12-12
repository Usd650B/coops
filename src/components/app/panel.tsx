import { cn } from "@/lib/utils";

/** A titled card for one part of a page, with optional actions on the right. */
export function Panel({
  id,
  title,
  description,
  actions,
  tone,
  children,
}: {
  id?: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: "alert";
  children: React.ReactNode;
}) {
  const headingId = `${id ?? title.toLowerCase().replace(/\W+/g, "-")}-heading`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "bg-card grid min-w-0 scroll-mt-20 gap-4 rounded-xl border p-5",
        tone === "alert" && "border-alert/40",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid gap-0.5">
          <h2
            id={headingId}
            className={cn(
              "text-[0.9375rem] font-medium",
              tone === "alert" && "text-alert",
            )}
          >
            {title}
          </h2>
          {description && (
            <p className="text-muted-foreground text-sm">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
      {children}
    </section>
  );
}
