import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatDuration } from "@/lib/calls/files";
import { cn } from "@/lib/utils";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { AlertActions } from "./alert-actions";
import type { AlertStatus } from "@/lib/supabase/database.types";

export const metadata = { title: "Alerts" };

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Nairobi",
});

const TABS: { key: string; label: string; statuses: AlertStatus[] }[] = [
  { key: "open", label: "Open", statuses: ["open", "acknowledged"] },
  { key: "resolved", label: "Resolved", statuses: ["resolved"] },
];

export default async function AlertsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0]!;
  const supabase = await createClient();
  const { data: alerts } = await supabase
    .from("alerts")
    .select("*")
    .eq("org_id", org.id)
    .in("status", tab.statuses)
    .order("created_at", { ascending: false })
    .limit(200);
  const callIds = [...new Set((alerts ?? []).map((a) => a.call_id))];
  const { data: calls } = callIds.length
    ? await supabase
        .from("calls")
        .select("id, original_filename, occurred_at, agent_id")
        .in("id", callIds)
    : { data: [] };
  const agentIds = [
    ...new Set((calls ?? []).map((c) => c.agent_id).filter((x): x is string => !!x)),
  ];
  const { data: agents } = agentIds.length
    ? await supabase.from("agents").select("id, display_name").in("id", agentIds)
    : { data: [] };
  const callById = new Map((calls ?? []).map((c) => [c.id, c]));
  const agentById = new Map((agents ?? []).map((a) => [a.id, a.display_name]));
  const canAct = can(role, "reviews.score");

  return (
    <>
      <PageHeader
        title="Alerts"
        description="Calls where a critical scorecard criterion was missed."
      />
      <PageBody className="grid gap-4">
        <nav aria-label="Alert status" className="bg-muted flex w-fit gap-1 rounded-lg p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/app/${org.slug}/alerts${t.key === "open" ? "" : `?tab=${t.key}`}`}
              aria-current={t.key === tab.key ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                t.key === tab.key
                  ? "bg-card text-foreground font-medium shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {!alerts?.length ? (
          <EmptyState
            icon={ShieldCheck}
            title={tab.key === "open" ? "No open alerts" : "Nothing resolved yet"}
            description="When a graded call misses a critical criterion, such as identity verification, it appears here."
          />
        ) : (
          <ul className="bg-card divide-y rounded-xl border">
            {alerts.map((a) => {
              const call = callById.get(a.call_id);
              const agent = call?.agent_id ? agentById.get(call.agent_id) : null;
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      a.status === "open"
                        ? "bg-alert"
                        : a.status === "acknowledged"
                          ? "bg-review"
                          : "bg-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      <Link
                        href={`/app/${org.slug}/calls/${a.call_id}`}
                        className="hover:text-foreground underline-offset-2 hover:underline"
                      >
                        {call?.original_filename ?? "Call"}
                      </Link>
                      {agent ? ` · ${agent}` : ""}
                      {a.start_ms != null ? ` · at ${formatDuration(a.start_ms)}` : ""}
                      {` · ${dateFmt.format(new Date(a.created_at))}`}
                      {a.status === "acknowledged" ? " · acknowledged" : ""}
                    </p>
                  </div>
                  {canAct && <AlertActions id={a.id} status={a.status} />}
                </li>
              );
            })}
          </ul>
        )}
      </PageBody>
    </>
  );
}
