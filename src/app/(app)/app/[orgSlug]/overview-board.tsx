"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Gauge,
  PhoneCall,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { KpiCard, KpiStrip, type Delta } from "@/components/app/kpi-strip";
import {
  SCORE_TIERS,
  TIER_CHIP,
  TIER_FILL,
  tierLabel,
  tierOf,
  type TierKey,
} from "@/lib/analytics/tiers";
import { cn } from "@/lib/utils";
import { CallDrawer } from "./call-drawer";

export type OverviewCall = {
  id: string;
  name: string;
  agentId: string | null;
  agentName: string | null;
  at: string;
  durationMs: number | null;
  languages: string[];
  score: number | null;
  flagged: boolean;
  breach: boolean;
};

export type OverviewData = {
  orgSlug: string;
  timeZone: string;
  previousLabel: string;
  kpis: {
    avgScore: number | null;
    avgScoreDelta: number | null;
    audited: number;
    auditedDelta: number | null;
    compliance: number | null;
    complianceDelta: number | null;
    ahtMs: number | null;
    ahtDeltaSeconds: number | null;
  };
  tiers: Record<TierKey, number>;
  sentiment: { positive: number; neutral: number; negative: number };
  languages: { lang: string; calls: number }[];
  flagged: number;
  topAgents: { id: string; name: string; calls: number; avg: number }[];
  gaps: { key: string; label: string; misses: number; share: number }[];
  themes: { label: string; calls: number; negative: number }[];
  calls: OverviewCall[];
  capped: boolean;
  showAgents: boolean;
};

type Tab = "all" | "flagged" | "breach";
type Sort = "newest" | "lowest" | "highest" | "longest";
type Filters = {
  tab: Tab;
  tier: TierKey | null;
  agent: string | null;
  q: string;
  sort: Sort;
};

const PAGE = 10;
const LANGUAGE_NAMES: Record<string, string> = {
  sw: "Swahili",
  en: "English",
  fr: "French",
  ar: "Arabic",
};
const langName = (code: string) =>
  LANGUAGE_NAMES[code.split(/[_-]/)[0]?.toLowerCase() ?? ""] ??
  code.toUpperCase();
const fmt = (n: number) => n.toLocaleString("en");
const pct = (v: number | null) =>
  v == null ? "—" : `${v.toLocaleString("en", { maximumFractionDigits: 1 })}%`;
const mmss = (ms: number | null) => {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const share = (n: number, d: number) => (d > 0 ? (100 * n) / d : 0);

/**
 * Bands two to five of the Overview: the headline cards, the score tiers with sentiment and
 * languages, top agents and recurring gaps, and the calls table. Every card, tier and agent
 * filters the table and scrolls to it; a row opens the quick inspector.
 */
export function OverviewBoard({
  data,
  explorer,
}: {
  data: OverviewData;
  /** The score trend chart, rendered on the server. */
  explorer: React.ReactNode;
}) {
  const [filters, setFilters] = useState<Filters>({
    tab: "all",
    tier: null,
    agent: null,
    q: "",
    sort: "newest",
  });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const tableRef = useRef<HTMLElement>(null);
  const close = useCallback(() => setOpen(null), []);

  const apply = (patch: Partial<Filters>, scroll = true) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
    if (scroll)
      tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const { kpis } = data;
  const tierTotal = SCORE_TIERS.reduce((a, t) => a + data.tiers[t.key], 0);
  const sentimentTotal =
    data.sentiment.positive + data.sentiment.neutral + data.sentiment.negative;
  const langTotal = data.languages.reduce((a, l) => a + l.calls, 0);

  const counts = useMemo(
    () => ({
      all: data.calls.length,
      flagged: data.calls.filter((c) => c.flagged).length,
      breach: data.calls.filter((c) => c.breach).length,
    }),
    [data.calls],
  );

  const rows = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const out = data.calls.filter(
      (c) =>
        (filters.tab === "all" ||
          (filters.tab === "flagged" ? c.flagged : c.breach)) &&
        (!filters.tier || tierOf(c.score) === filters.tier) &&
        (!filters.agent || c.agentId === filters.agent) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.agentName ?? "").toLowerCase().includes(q) ||
          c.languages.some((l) => langName(l).toLowerCase().includes(q))),
    );
    const by: Record<Sort, (a: OverviewCall, b: OverviewCall) => number> = {
      newest: (a, b) => b.at.localeCompare(a.at),
      lowest: (a, b) => (a.score ?? 101) - (b.score ?? 101),
      highest: (a, b) => (b.score ?? -1) - (a.score ?? -1),
      longest: (a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0),
    };
    return out.sort(by[filters.sort]);
  }, [data.calls, filters]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const agentsInTable = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of data.calls)
      if (c.agentId) m.set(c.agentId, c.agentName ?? "Unnamed agent");
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data.calls]);
  const agentName = filters.agent
    ? (agentsInTable.find(([id]) => id === filters.agent)?.[1] ?? "Agent")
    : null;

  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: data.timeZone,
  });

  const d = (value: number | null, unit: Delta["unit"], good: Delta["good"]) =>
    ({ value, unit, good }) satisfies Delta;

  return (
    <>
      {/* Band 2: headline cards */}
      <KpiStrip>
        <KpiCard
          label="Average QA score"
          value={pct(kpis.avgScore)}
          icon={Gauge}
          delta={d(kpis.avgScoreDelta, "pts", "up")}
          previousLabel={data.previousLabel}
          hint="Lowest first below"
          onClick={() => apply({ sort: "lowest", tab: "all", tier: null })}
          active={filters.sort === "lowest" && filters.tab === "all"}
        />
        <KpiCard
          label="Audited calls"
          value={fmt(kpis.audited)}
          icon={PhoneCall}
          delta={d(kpis.auditedDelta, "", "up")}
          previousLabel={data.previousLabel}
          hint={data.flagged ? `${fmt(data.flagged)} flagged` : "None flagged"}
          onClick={() =>
            apply({
              tab: "all",
              tier: null,
              agent: null,
              q: "",
              sort: "newest",
            })
          }
        />
        <KpiCard
          label="Compliance rate"
          value={pct(kpis.compliance)}
          icon={ShieldCheck}
          tone={
            kpis.compliance != null && kpis.compliance < 90 ? "alert" : "pass"
          }
          delta={d(kpis.complianceDelta, "pts", "up")}
          previousLabel={data.previousLabel}
          hint="Calls with no rule breached"
          onClick={() => apply({ tab: "breach", tier: null })}
          active={filters.tab === "breach"}
        />
        <KpiCard
          label="Average handle time"
          value={mmss(kpis.ahtMs)}
          icon={Clock}
          delta={d(kpis.ahtDeltaSeconds, "s", "down")}
          previousLabel={data.previousLabel}
          hint="Longest first below"
          onClick={() => apply({ sort: "longest" })}
          active={filters.sort === "longest"}
        />
      </KpiStrip>

      {/* Band 3: trend on the left, mix on the right */}
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">{explorer}</div>
        <section
          aria-labelledby="quality-mix"
          className="bg-card grid gap-5 rounded-xl border p-5 lg:col-span-5"
        >
          <div className="grid gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="quality-mix" className="text-[0.9375rem] font-medium">
                Quality mix
              </h2>
              <span className="text-muted-foreground text-xs">
                {fmt(tierTotal)} audited
              </span>
            </div>
            <div
              className="bg-muted flex h-2.5 overflow-hidden rounded-full"
              aria-hidden
            >
              {SCORE_TIERS.map((t) =>
                data.tiers[t.key] ? (
                  <span
                    key={t.key}
                    className={cn("h-full", TIER_FILL[t.key])}
                    style={{ width: `${share(data.tiers[t.key], tierTotal)}%` }}
                  />
                ) : null,
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SCORE_TIERS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() =>
                    apply({ tier: filters.tier === t.key ? null : t.key })
                  }
                  aria-pressed={filters.tier === t.key}
                  className={cn(
                    "hover:bg-muted/60 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors",
                    filters.tier === t.key && "border-brand bg-brand-soft/40",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        TIER_FILL[t.key],
                      )}
                    />
                    <span className="min-w-0">
                      <span className="block truncate">{t.label}</span>
                      <span className="text-muted-foreground block text-[0.6875rem]">
                        {t.range}
                      </span>
                    </span>
                  </span>
                  <span className="tabular-nums">{fmt(data.tiers[t.key])}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2.5 border-t pt-4">
            <h3 className="text-sm font-medium">Customer sentiment</h3>
            {sentimentTotal === 0 ? (
              <p className="text-muted-foreground text-sm">
                Appears once audited calls carry a sentiment.
              </p>
            ) : (
              <ul className="grid gap-2">
                {(
                  [
                    ["positive", "Positive", "bg-pass"],
                    ["neutral", "Neutral", "bg-series"],
                    ["negative", "Frustrated", "bg-alert"],
                  ] as const
                ).map(([k, label, fill]) => (
                  <li
                    key={k}
                    className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-2 text-sm"
                  >
                    <span>{label}</span>
                    <span className="bg-muted h-[5px] overflow-hidden rounded-full">
                      <span
                        className={cn("block h-full rounded-full", fill)}
                        style={{
                          width: `${share(data.sentiment[k], sentimentTotal)}%`,
                        }}
                      />
                    </span>
                    <span className="text-muted-foreground text-right text-xs tabular-nums">
                      {Math.round(share(data.sentiment[k], sentimentTotal))}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-2.5 border-t pt-4">
            <h3 className="text-sm font-medium">Language mix</h3>
            {langTotal === 0 ? (
              <p className="text-muted-foreground text-sm">
                Appears once audited calls are transcribed.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data.languages.map((l) => (
                  <button
                    key={l.lang}
                    type="button"
                    onClick={() => apply({ q: langName(l.lang) })}
                    className="bg-muted/60 hover:bg-muted rounded-full px-2.5 py-1 text-xs"
                  >
                    {langName(l.lang)}{" "}
                    <span className="text-muted-foreground tabular-nums">
                      {Math.round(share(l.calls, langTotal))}%
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Band 4: coaching insights */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {data.showAgents && (
          <section
            aria-labelledby="top-agents"
            className="bg-card grid gap-3 rounded-xl border p-5"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="top-agents" className="text-[0.9375rem] font-medium">
                Top agents
              </h2>
              <Link
                href={`/app/${data.orgSlug}/leaderboard`}
                className="text-brand-ink text-xs hover:underline"
              >
                Leaderboard
              </Link>
            </div>
            {data.topAgents.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Agents appear here once their calls are audited.
              </p>
            ) : (
              <ol className="grid gap-1">
                {data.topAgents.map((a, i) => {
                  const t = tierOf(a.avg);
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() =>
                          apply({ agent: filters.agent === a.id ? null : a.id })
                        }
                        aria-pressed={filters.agent === a.id}
                        className={cn(
                          "hover:bg-muted/60 grid w-full grid-cols-[1.25rem_minmax(0,9rem)_1fr_3.25rem] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm",
                          filters.agent === a.id && "bg-brand-soft/50",
                        )}
                      >
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {i + 1}
                        </span>
                        <span className="truncate">{a.name}</span>
                        <span className="bg-muted h-[5px] overflow-hidden rounded-full">
                          {t && (
                            <span
                              className={cn(
                                "block h-full rounded-full",
                                TIER_FILL[t],
                              )}
                              style={{ width: `${Math.max(2, a.avg)}%` }}
                            />
                          )}
                        </span>
                        <span className="text-right tabular-nums">
                          {pct(a.avg)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}

        <section
          aria-labelledby="recurring-gaps"
          className={cn(
            "bg-card grid gap-4 rounded-xl border p-5",
            !data.showAgents && "lg:col-span-2",
          )}
        >
          <div className="grid gap-2.5">
            <h2 id="recurring-gaps" className="text-[0.9375rem] font-medium">
              Recurring gaps
            </h2>
            {data.gaps.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No scorecard item has been missed on audited calls in this
                period.
              </p>
            ) : (
              <ul className="grid gap-2">
                {data.gaps.map((g) => (
                  <li
                    key={g.key}
                    className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-3 text-sm"
                  >
                    <span className="truncate" title={g.label}>
                      {g.label}
                    </span>
                    <span className="bg-muted h-[5px] overflow-hidden rounded-full">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          g.share >= 30 ? "bg-alert" : "bg-review",
                        )}
                        style={{ width: `${Math.max(3, g.share)}%` }}
                      />
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {fmt(g.misses)} missed
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {data.themes.length > 0 && (
            <div className="grid gap-2.5 border-t pt-4">
              <h3 className="text-sm font-medium">Why customers called</h3>
              <div className="flex flex-wrap gap-1.5">
                {data.themes.map((t) => (
                  <span
                    key={t.label}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs",
                      t.negative > t.calls / 2 && "border-alert/40 text-alert",
                    )}
                    title={`${fmt(t.negative)} of ${fmt(t.calls)} with a frustrated caller`}
                  >
                    {t.label}{" "}
                    <span className="text-muted-foreground tabular-nums">
                      {fmt(t.calls)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Band 5: calls table */}
      <section
        ref={tableRef}
        aria-labelledby="recent-calls"
        className="bg-card min-w-0 scroll-mt-20 overflow-hidden rounded-xl border"
      >
        <div className="grid gap-3 border-b p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="recent-calls" className="text-[0.9375rem] font-medium">
              Audited calls
            </h2>
            <div
              role="tablist"
              aria-label="Show"
              className="bg-muted inline-flex rounded-lg p-0.5"
            >
              {(
                [
                  ["all", "All"],
                  ["flagged", "Flagged"],
                  ["breach", "Compliance breaches"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={filters.tab === k}
                  onClick={() => apply({ tab: k }, false)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs whitespace-nowrap sm:text-sm",
                    filters.tab === k
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}{" "}
                  <span className="text-muted-foreground tabular-nums">
                    {fmt(counts[k])}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-48 flex-1">
              <span className="sr-only">Search calls</span>
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => apply({ q: e.target.value }, false)}
                placeholder="Search file, agent or language"
                className="bg-background focus-visible:ring-ring/50 h-9 w-full rounded-lg border pr-3 pl-8 text-sm outline-none focus-visible:ring-2"
              />
            </label>
            {data.showAgents && agentsInTable.length > 0 && (
              <label>
                <span className="sr-only">Agent</span>
                <select
                  value={filters.agent ?? ""}
                  onChange={(e) =>
                    apply({ agent: e.target.value || null }, false)
                  }
                  className="bg-background h-9 rounded-lg border px-2.5 text-sm"
                >
                  <option value="">All agents</option>
                  {agentsInTable.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="sr-only">Sort</span>
              <select
                value={filters.sort}
                onChange={(e) => apply({ sort: e.target.value as Sort }, false)}
                className="bg-background h-9 rounded-lg border px-2.5 text-sm"
              >
                <option value="newest">Newest</option>
                <option value="lowest">Lowest score</option>
                <option value="highest">Highest score</option>
                <option value="longest">Longest</option>
              </select>
            </label>
          </div>
          {(filters.tier || agentName) && (
            <div className="flex flex-wrap gap-1.5">
              {filters.tier && (
                <FilterChip onClear={() => apply({ tier: null }, false)}>
                  {tierLabel(filters.tier)}
                </FilterChip>
              )}
              {agentName && (
                <FilterChip onClear={() => apply({ agent: null }, false)}>
                  {agentName}
                </FilterChip>
              )}
            </div>
          )}
        </div>

        {shown.length === 0 ? (
          <p className="text-muted-foreground px-4 py-12 text-center text-sm">
            {data.calls.length === 0
              ? "No call audited in this period."
              : "No call matches these filters."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[0.8125rem]">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Call</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Score</th>
                  <th className="hidden px-3 py-2.5 font-medium sm:table-cell">
                    Compliance
                  </th>
                  <th className="hidden px-3 py-2.5 font-medium xl:table-cell">
                    Language
                  </th>
                  <th className="hidden px-3 py-2.5 text-right font-medium xl:table-cell">
                    Length
                  </th>
                  <th className="px-4 py-2.5">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((c) => {
                  const t = tierOf(c.score);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setOpen(c.id)}
                      className="hover:bg-muted/40 cursor-pointer"
                    >
                      <td className="max-w-0 px-4 py-2.5">
                        <span className="block truncate font-medium">
                          {c.name}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {c.agentName ?? "No agent"}
                        </span>
                      </td>
                      <td className="text-muted-foreground px-3 py-2.5 whitespace-nowrap">
                        {dateFmt.format(new Date(c.at))}
                      </td>
                      <td className="px-3 py-2.5">
                        {t ? (
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                              TIER_CHIP[t],
                            )}
                          >
                            {pct(c.score)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="hidden px-3 py-2.5 sm:table-cell">
                        {c.breach ? (
                          <span className="text-alert text-xs font-medium">
                            Breach
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            Clear
                          </span>
                        )}
                      </td>
                      <td className="text-muted-foreground hidden px-3 py-2.5 xl:table-cell">
                        {c.languages.map(langName).join(", ") || "—"}
                      </td>
                      <td className="text-muted-foreground hidden px-3 py-2.5 text-right tabular-nums xl:table-cell">
                        {mmss(c.durationMs)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(c.id);
                          }}
                          className="text-brand-ink text-xs font-medium hover:underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs">
          <span>
            {rows.length === 0
              ? "0 calls"
              : `${page * PAGE + 1}–${Math.min(rows.length, (page + 1) * PAGE)} of ${fmt(rows.length)}`}
            {data.capped && " · latest calls only, "}
            {data.capped && (
              <Link
                href={`/app/${data.orgSlug}/calls`}
                className="text-brand-ink hover:underline"
              >
                open the Call library for all
              </Link>
            )}
          </span>
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="hover:bg-muted grid size-7 place-items-center rounded-md disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="tabular-nums">
              {page + 1} / {pages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
              disabled={page >= pages - 1}
              className="hover:bg-muted grid size-7 place-items-center rounded-md disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </button>
          </span>
        </div>
      </section>

      <CallDrawer orgSlug={data.orgSlug} callId={open} onClose={close} />
    </>
  );
}

function FilterChip({
  children,
  onClear,
}: {
  children: string;
  onClear: () => void;
}) {
  return (
    <span className="bg-brand-soft text-brand-ink inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-xs font-medium">
      {children}
      <button
        type="button"
        onClick={onClear}
        className="hover:bg-brand/10 grid size-4 place-items-center rounded-full"
        aria-label={`Clear ${children}`}
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
