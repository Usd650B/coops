import { ChevronDown } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Accessible native <select> styled to match inputs. Works without JS inside server forms. */
export function NativeSelect({
  name,
  label,
  error,
  className,
  children,
  id,
  ...props
}: React.ComponentProps<"select"> & {
  name: string;
  label: string;
  error?: string;
}) {
  const fieldId = id ?? name;
  return (
    <div className={cn("grid gap-2", className)}>
      <Label htmlFor={fieldId}>{label}</Label>
      <div className="relative">
        <select
          id={fieldId}
          name={name}
          aria-invalid={!!error}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 aria-invalid:border-destructive h-10 w-full appearance-none rounded-md border px-3 pr-9 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
      </div>
      {error && (
        <p
          id={`${fieldId}-error`}
          className="text-destructive text-sm"
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}

/** The same select without its own label, for rows that label it elsewhere. */
export function SelectControl({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select
        className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 aria-invalid:border-destructive h-10 w-full appearance-none rounded-md border px-3 pr-9 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
        aria-hidden="true"
      />
    </div>
  );
}
