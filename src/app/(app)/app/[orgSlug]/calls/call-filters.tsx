"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  COMPLIANCE_OPTIONS,
  DEFAULT_DIR,
  LANGUAGE_OPTIONS,
  STATUS_OPTIONS,
  validDay,
  type CallListParams,
} from "@/lib/calls/list-params";
import { cn } from "@/lib/utils";

const control =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]";

/**
 * Search and filters for the All calls table. A plain GET form, so it works before the page's
 * scripts load; with them, a choice in a list applies at once and empty fields stay out of the URL.
 */
export function CallFilters({
  basePath,
  params,
  agents,
  departments,
  teams,
  showPeople,
}: {
  basePath: string;
  params: CallListParams;
  agents: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  teams: { id: string; name: string; departmentId: string | null }[];
  /** Agent, department and team filters, for people who see everyone's calls. */
  showPeople: boolean;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  function apply() {
    if (!form.current) return;
    const out = new URLSearchParams();
    for (const [key, value] of new FormData(form.current))
      if (typeof value === "string" && value.trim()) out.set(key, value.trim());
    const query = out.toString();
    router.push(query ? `${basePath}?${query}` : basePath, { scroll: false });
  }

  // A date applies once it is a whole, real date (not while the year is half typed).
  const onDate = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    if (v === "" || validDay(v)) apply();
  };

  return (
    <form
      ref={form}
      role="search"
      aria-label="Filter calls"
      action={basePath}
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      {params.list !== "audited" && (
        <input type="hidden" name="list" value={params.list} />
      )}
      {params.sort !== "date" && (
        <input type="hidden" name="sort" value={params.sort} />
      )}
      {params.dir !== DEFAULT_DIR[params.sort] && (
        <input type="hidden" name="dir" value={params.dir} />
      )}
      {/* The dashboard's drill-downs: kept while other filters change, removed from their chips. */}
      {params.missed && (
        <input type="hidden" name="missed" value={params.missed} />
      )}
      {params.rule && <input type="hidden" name="rule" value={params.rule} />}
      {params.resolution && (
        <input type="hidden" name="resolution" value={params.resolution} />
      )}
      <div className="relative">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          name="q"
          defaultValue={params.q}
          maxLength={100}
          aria-label="Search calls"
          placeholder="Call ID, file, reference or agent"
          className={cn(control, "w-72 pr-3 pl-9")}
        />
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="date"
          name="from"
          defaultValue={params.from ?? ""}
          aria-label="From date"
          className={control}
          onChange={onDate}
        />
        <span className="text-muted-foreground text-sm">to</span>
        <input
          type="date"
          name="to"
          defaultValue={params.to ?? ""}
          aria-label="To date"
          className={control}
          onChange={onDate}
        />
      </div>
      {showPeople && (
        <select
          name="agent"
          aria-label="Agent"
          defaultValue={params.agent ?? ""}
          className={cn(control, "max-w-48")}
          onChange={apply}
        >
          <option value="">All agents</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      {showPeople && departments.length > 0 && (
        <select
          name="department"
          aria-label="Department"
          defaultValue={params.department ?? ""}
          className={cn(control, "max-w-48")}
          onChange={apply}
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      )}
      {showPeople && teams.length > 0 && (
        <select
          name="team"
          aria-label="Team"
          defaultValue={params.team ?? ""}
          className={cn(control, "max-w-48")}
          onChange={apply}
        >
          <option value="">All teams</option>
          {teams
            .filter(
              (t) =>
                !params.department ||
                t.departmentId === params.department ||
                t.id === params.team,
            )
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
      )}
      <select
        name="status"
        aria-label={params.list === "audited" ? "Result" : "Status"}
        defaultValue={params.status ?? ""}
        className={control}
        onChange={apply}
      >
        <option value="">
          {params.list === "audited" ? "Any result" : "Any status"}
        </option>
        {STATUS_OPTIONS[params.list].map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <select
        name="language"
        aria-label="Language"
        defaultValue={params.language ?? ""}
        className={control}
        onChange={apply}
      >
        <option value="">Any language</option>
        {LANGUAGE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {params.list === "audited" && (
        <select
          name="compliance"
          aria-label="Compliance"
          defaultValue={params.compliance ?? ""}
          className={control}
          onChange={apply}
        >
          <option value="">Any compliance</option>
          {COMPLIANCE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      <button type="submit" className="sr-only">
        Apply filters
      </button>
    </form>
  );
}
