import Link from "next/link";
import { Mail } from "lucide-react";
import {
  AdminHeader,
  StatusPill,
  adminDateTime,
  type PillTone,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import type { DemoRequestRow } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";
import { setDemoStatus } from "../actions";

export const metadata = { title: "Enquiries" };

type Status = DemoRequestRow["status"];
const STATUSES: { value: Status; label: string; tone: PillTone }[] = [
  { value: "new", label: "New", tone: "brand" },
  { value: "contacted", label: "Contacted", tone: "review" },
  { value: "closed", label: "Closed", tone: "neutral" },
];
const NEXT_ACTION: Record<Status, { to: Status; label: string }[]> = {
  new: [
    { to: "contacted", label: "Mark contacted" },
    { to: "closed", label: "Close" },
  ],
  contacted: [
    { to: "closed", label: "Close" },
    { to: "new", label: "Move back to new" },
  ],
  closed: [{ to: "new", label: "Reopen" }],
};

/** Demo and pricing requests sent from the website, by status. */
export default async function DemoRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const active: Status | "all" = STATUSES.some((s) => s.value === sp.status)
    ? (sp.status as Status)
    : "all";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("demo_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);
  const all = data ?? [];
  const rows = active === "all" ? all : all.filter((r) => r.status === active);
  const countOf = (s: Status | "all") =>
    s === "all" ? all.length : all.filter((r) => r.status === s).length;
  const tabs = [
    { value: "all" as const, label: "All" },
    ...STATUSES.map(({ value, label }) => ({ value, label })),
  ];

  return (
    <>
      <AdminHeader
        title="Enquiries"
        description="Requests for a demo or a price, sent from the website. Reply by email, then mark them so the team knows."
      />

      <nav
        aria-label="Filter enquiries"
        className="bg-muted/60 inline-flex w-fit max-w-full overflow-x-auto rounded-lg p-0.5"
      >
        {tabs.map((t) => (
          <Link
            key={t.value}
            href={
              t.value === "all"
                ? "/admin/demo-requests"
                : `/admin/demo-requests?status=${t.value}`
            }
            aria-current={active === t.value ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
              active === t.value
                ? "bg-card text-foreground font-medium shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            <span className="text-muted-foreground ml-1.5 tabular-nums">
              {countOf(t.value)}
            </span>
          </Link>
        ))}
      </nav>

      {error && <p className="text-alert text-sm">{error.message}</p>}

      {rows.length === 0 ? (
        <div className="bg-card text-muted-foreground rounded-xl border px-6 py-12 text-center text-sm">
          {active === "new"
            ? "No new enquiries. Every request has had a reply."
            : "No enquiries here yet."}
        </div>
      ) : (
        <ul className="bg-card divide-y overflow-hidden rounded-xl border">
          {rows.map((r) => {
            const status = STATUSES.find((s) => s.value === r.status)!;
            return (
              <li
                key={r.id}
                className="grid gap-4 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="grid min-w-0 gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">{r.name}</span>
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    <span className="text-muted-foreground text-xs">
                      {adminDateTime(r.created_at)}
                    </span>
                  </div>
                  <dl className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    <div className="flex gap-1.5">
                      <dt className="sr-only">Company</dt>
                      <dd className="text-foreground">
                        {r.company}
                        {r.country ? `, ${r.country}` : ""}
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt>Email</dt>
                      <dd>
                        <a
                          href={`mailto:${r.email}`}
                          className="text-brand-ink underline-offset-2 hover:underline"
                        >
                          {r.email}
                        </a>
                      </dd>
                    </div>
                    {r.monthly_calls && (
                      <div className="flex gap-1.5">
                        <dt>Calls a month</dt>
                        <dd className="text-foreground">{r.monthly_calls}</dd>
                      </div>
                    )}
                    <div className="flex gap-1.5">
                      <dt>Language</dt>
                      <dd className="text-foreground">
                        {r.locale === "sw" ? "Kiswahili" : "English"}
                      </dd>
                    </div>
                  </dl>
                  {r.message && (
                    <p className="bg-muted/50 prose-measure rounded-md px-3 py-2 text-sm whitespace-pre-wrap">
                      {r.message}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-stretch">
                  <Button asChild size="sm">
                    <a href={`mailto:${r.email}`}>
                      <Mail className="size-4" />
                      Reply
                    </a>
                  </Button>
                  {NEXT_ACTION[r.status].map((a) => (
                    <form key={a.to} action={setDemoStatus}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="status" value={a.to} />
                      <Button
                        size="sm"
                        variant="outline"
                        type="submit"
                        className="w-full"
                      >
                        {a.label}
                      </Button>
                    </form>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
