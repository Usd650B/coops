import Link from "next/link";
import { ArrowRight, Headphones, Search, Upload } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { formatDuration } from "@/lib/calls/files";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import {
  AUDIT_REASON,
  CallStatusBadge,
  IN_PROGRESS,
  languageName,
} from "@/components/app/call-status";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AuditCallButton, RetryCallButton } from "./call-buttons";
import type { CallStatus } from "@/lib/supabase/database.types";

export const metadata = { title: "Calls" };

const PAGE_SIZE = 50;
const FILTERS: { key: string; label: string; statuses: CallStatus[] | null }[] =
  [
    { key: "all", label: "All", statuses: null },
    { key: "audited", label: "Audited", statuses: ["scored", "needs_review"] },
    {
      key: "processing",
      label: "Waiting for preparation",
      statuses: ["queued", "transcribing"],
    },
    { key: "ready", label: "Ready to audit", statuses: ["transcribed"] },
    { key: "auditing", label: "Auditing", statuses: ["grading"] },
    { key: "needs_review", label: "Needs review", statuses: ["needs_review"] },
    { key: "not_audited", label: "Not audited", statuses: ["not_sampled"] },
    { key: "failed", label: "Failed", statuses: ["failed"] },
  ];

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});

export default async function CallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ status?: string; q?: string; page?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const filter = FILTERS.find((f) => f.key === sp.status) ?? FILTERS[0]!;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("calls")
    .select(
      "id, original_filename, source, status, failure_reason, audit_reason, audio_expires_at, audio_deleted_at, occurred_at, created_at, duration_ms, languages, final_evaluation_id, reviewed_at, agent:agents(display_name)",
      {
        count: "exact",
      },
    )
    .eq("org_id", org.id)
    .neq("status", "uploading")
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (filter.statuses) query = query.in("status", filter.statuses);
  if (q)
    query = query.ilike(
      "original_filename",
      `%${q.replace(/[%_\\]/g, "\\$&")}%`,
    );
  const { data: calls, count } = await query;

  const rows = (calls ?? []) as unknown as Array<{
    id: string;
    original_filename: string;
    source: string;
    status: CallStatus;
    failure_reason: string | null;
    audit_reason: string | null;
    audio_expires_at: string | null;
    audio_deleted_at: string | null;
    occurred_at: string | null;
    created_at: string;
    duration_ms: number | null;
    languages: string[];
    final_evaluation_id: string | null;
    reviewed_at: string | null;
    agent: { display_name: string } | null;
  }>;
  const finalIds = rows.flatMap((r) =>
    r.final_evaluation_id ? [r.final_evaluation_id] : [],
  );
  const { data: evals } = finalIds.length
    ? await supabase
        .from("evaluations")
        .select("call_id, score_pct, passed, auto_failed, kind")
        .in("id", finalIds)
    : { data: [] };
  const scoreOf = new Map<
    string,
    { pct: number; passed: boolean; autoFailed: boolean; reviewed: boolean }
  >();
  for (const e of evals ?? [])
    scoreOf.set(e.call_id, {
      pct: Number(e.score_pct),
      passed: e.passed,
      autoFailed: e.auto_failed,
      reviewed: e.kind === "human",
    });
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canUpload = can(role, "calls.upload");
  const now = Date.now();
  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = {
      status: filter.key === "all" ? undefined : filter.key,
      q: q || undefined,
      ...over,
    };
    for (const [k, v] of Object.entries(merged))
      if (v !== undefined && v !== "" && !(k === "page" && String(v) === "1"))
        p.set(k, String(v));
    const s = p.toString();
    return `/app/${org.slug}/calls${s ? `?${s}` : ""}`;
  };
  const isEmptyOrg = total === 0 && filter.key === "all" && !q;
  // Uploaded calls that are prepared and wait for someone to press "Audit".
  const { count: readyCount } = await supabase
    .from("calls")
    .select("id", { count: "exact", head: true })
    .eq("org_id", org.id)
    .eq("source", "upload")
    .eq("status", "transcribed");
  const canAudit = can(role, "reviews.score");

  return (
    <>
      <PageHeader
        title="Calls"
        description={
          role === "agent"
            ? "Your recorded calls and their scores."
            : "Every call uploaded or received from your phone system."
        }
        actions={
          canUpload && (
            <Button asChild>
              <Link href={`/app/${org.slug}/calls/upload`}>
                <Upload /> Upload calls
              </Link>
            </Button>
          )
        }
      />
      <AutoRefresh active={rows.some((r) => IN_PROGRESS.includes(r.status))} />
      <PageBody className="grid gap-5">
        {isEmptyOrg ? (
          <EmptyState
            icon={Headphones}
            title={
              role === "agent" ? "No calls yet" : "Upload your first calls"
            }
            description={
              role === "agent"
                ? "Calls assigned to you will appear here once your QA team uploads them."
                : "Drop in recordings, whole folders or ZIP files. Each call is prepared (agent and caller separated, Swahili and English) and scored against your scorecard."
            }
            action={
              canUpload && (
                <Button asChild>
                  <Link href={`/app/${org.slug}/calls/upload`}>
                    <Upload /> Upload calls
                  </Link>
                </Button>
              )
            }
          />
        ) : (
          <>
            {canAudit && (readyCount ?? 0) > 0 && (
              <div className="bg-accent text-accent-foreground flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm">
                <p>
                  <strong className="font-medium">
                    {readyCount} uploaded call
                    {readyCount === 1 ? " is" : "s are"} prepared and waiting
                    for the audit.
                  </strong>
                </p>
                <Button size="sm" asChild>
                  <Link href={`/app/${org.slug}/calls/prepare`}>
                    Continue to preparation <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav
                aria-label="Filter calls"
                className="bg-muted flex flex-wrap gap-1 rounded-lg p-1"
              >
                {FILTERS.map((f) => (
                  <Link
                    key={f.key}
                    href={href({
                      status: f.key === "all" ? undefined : f.key,
                      page: undefined,
                    })}
                    aria-current={f.key === filter.key ? "page" : undefined}
                    className={cn(
                      "rounded-md px-3 py-1 text-sm",
                      f.key === filter.key
                        ? "bg-card text-foreground font-medium shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </Link>
                ))}
              </nav>
              <form
                role="search"
                className="relative"
                action={`/app/${org.slug}/calls`}
              >
                {filter.key !== "all" && (
                  <input type="hidden" name="status" value={filter.key} />
                )}
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <label htmlFor="call-search" className="sr-only">
                  Search by file name
                </label>
                <input
                  id="call-search"
                  name="q"
                  defaultValue={q}
                  placeholder="Search file names"
                  className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/40 h-9 w-64 rounded-md border pr-3 pl-9 text-sm outline-none focus-visible:ring-[3px]"
                />
              </form>
            </div>

            {rows.length === 0 ? (
              <p className="text-muted-foreground py-10 text-center text-sm">
                No calls match these filters.
              </p>
            ) : (
              <div className="bg-card overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead className="text-muted-foreground border-b text-left text-xs">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Call
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Agent
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Length
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Language
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Score
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((c) => (
                      <tr key={c.id} className="hover:bg-muted/40">
                        <td className="max-w-[340px] px-4 py-3">
                          <Link
                            href={`/app/${org.slug}/calls/${c.id}`}
                            className="block truncate font-medium hover:underline"
                            title={c.original_filename}
                          >
                            {c.original_filename}
                          </Link>
                          <span className="text-muted-foreground text-xs">
                            {c.occurred_at
                              ? dateFmt.format(new Date(c.occurred_at))
                              : `${c.source === "upload" ? "Uploaded" : "Received"} ${dateFmt.format(new Date(c.created_at))}`}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {c.agent?.display_name ?? (
                            <span className="text-muted-foreground">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {formatDuration(c.duration_ms)}
                        </td>
                        <td className="px-4 py-3">
                          {c.languages.length
                            ? c.languages.map(languageName).join(", ")
                            : "—"}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {(() => {
                            const sc = scoreOf.get(c.id);
                            if (!sc)
                              return (
                                <span className="text-muted-foreground">—</span>
                              );
                            return (
                              <span
                                className={
                                  sc.passed ? "text-pass" : "text-alert"
                                }
                                title={
                                  sc.autoFailed
                                    ? "Critical criterion missed"
                                    : sc.passed
                                      ? "Pass"
                                      : "Fail"
                                }
                              >
                                {Math.round(sc.pct)}%
                                {sc.autoFailed && (
                                  <span className="ml-1 text-xs">critical</span>
                                )}
                                {sc.reviewed && (
                                  <span
                                    className="text-muted-foreground ml-1 text-xs"
                                    title="Checked by a reviewer"
                                  >
                                    reviewed
                                  </span>
                                )}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <CallStatusBadge status={c.status} />
                          {c.status === "not_sampled" && c.audit_reason && (
                            <p className="text-muted-foreground mt-1 text-xs">
                              {AUDIT_REASON[c.audit_reason] ?? c.audit_reason}
                            </p>
                          )}
                          {c.status === "failed" && c.failure_reason && (
                            <p
                              className="text-muted-foreground mt-1 max-w-[260px] truncate text-xs"
                              title={c.failure_reason}
                            >
                              {c.failure_reason}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {c.status === "failed" && canUpload && (
                            <RetryCallButton callId={c.id} />
                          )}
                          {c.status === "transcribed" &&
                            c.source === "upload" &&
                            canAudit && (
                              <Button size="sm" variant="outline" asChild>
                                <Link href={`/app/${org.slug}/calls/prepare`}>
                                  Audit <ArrowRight />
                                </Link>
                              </Button>
                            )}
                          {c.status === "not_sampled" &&
                            canUpload &&
                            !c.audio_deleted_at &&
                            (!c.audio_expires_at ||
                              Date.parse(c.audio_expires_at) > now) && (
                              <AuditCallButton callId={c.id} />
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {pages > 1 && (
              <nav
                aria-label="Pagination"
                className="text-muted-foreground flex items-center justify-between text-sm"
              >
                <span>
                  {(page - 1) * PAGE_SIZE + 1}–
                  {Math.min(page * PAGE_SIZE, total)} of {total}
                </span>
                <span className="flex gap-2">
                  {page > 1 && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href({ page: page - 1 })}>Previous</Link>
                    </Button>
                  )}
                  {page < pages && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href({ page: page + 1 })}>Next</Link>
                    </Button>
                  )}
                </span>
              </nav>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}
