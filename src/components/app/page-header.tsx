import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-8 pb-2 sm:px-6 lg:px-8",
        className,
      )}
    >
      <div className="grid min-w-0 gap-1">
        <h1 className="font-serif text-[2rem] leading-[1.1] font-normal tracking-[-0.035em]">
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground prose-measure text-[0.9375rem]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageBody({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-4 pt-4 pb-10 sm:px-6 lg:px-8", className)}>
      {children}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-card flex flex-col items-center rounded-xl border px-6 py-14 text-center">
      <span className="bg-brand-soft text-brand-ink mb-4 grid size-11 place-items-center rounded-xl">
        <Icon className="size-5" />
      </span>
      <h2 className="font-serif text-xl tracking-[-0.02em]">{title}</h2>
      <p className="text-muted-foreground prose-measure mt-1 text-sm">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
