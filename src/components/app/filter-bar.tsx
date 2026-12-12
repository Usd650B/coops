"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type FilterSelect = {
  /** The URL parameter. */
  name: string;
  /** Read out by screen readers. */
  label: string;
  /** The first choice, which clears the filter, such as "All teams". */
  allLabel: string;
  value: string | null;
  options: { value: string; label: string }[];
};

/** A search box before the lists; it applies on Enter. */
export type FilterSearch = {
  name: string;
  label: string;
  placeholder: string;
  value: string;
};

const control =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 max-w-52 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]";

/**
 * Drop-down filters kept in the URL, so a view can be shared. A plain GET form, so it works before
 * the page's scripts load; with them, a choice applies at once and empty choices stay out of the
 * URL. Lists with nothing to choose from are left out.
 */
export function FilterBar({
  basePath,
  selects,
  keep = {},
  label = "Filters",
  search,
}: {
  basePath: string;
  selects: FilterSelect[];
  search?: FilterSearch;
  /** Other parameters the page keeps, such as the period. */
  keep?: Record<string, string | null | undefined>;
  label?: string;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const shown = selects.filter((s) => s.options.length > 0);
  if (!shown.length && !search) return null;

  function apply() {
    if (!form.current) return;
    const out = new URLSearchParams();
    for (const [key, value] of new FormData(form.current))
      if (typeof value === "string" && value.trim()) out.set(key, value.trim());
    const query = out.toString();
    router.push(query ? `${basePath}?${query}` : basePath, { scroll: false });
  }

  return (
    <form
      // Fresh choices when the URL changes some other way, such as "Clear filters".
      key={[
        search ? `${search.name}=${search.value}` : "",
        ...shown.map((s) => `${s.name}=${s.value ?? ""}`),
      ].join("&")}
      ref={form}
      role="search"
      aria-label={label}
      action={basePath}
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      {Object.entries(keep).map(([name, value]) =>
        value ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null,
      )}
      {search && (
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            name={search.name}
            defaultValue={search.value}
            maxLength={100}
            aria-label={search.label}
            placeholder={search.placeholder}
            className={cn(control, "w-64 max-w-full pr-3 pl-9")}
          />
        </div>
      )}
      {shown.map((s) => (
        <select
          key={s.name}
          name={s.name}
          aria-label={s.label}
          defaultValue={s.value ?? ""}
          className={cn(control, s.value && "border-foreground/30")}
          onChange={apply}
        >
          <option value="">{s.allLabel}</option>
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ))}
      <button type="submit" className="sr-only">
        Apply filters
      </button>
    </form>
  );
}
