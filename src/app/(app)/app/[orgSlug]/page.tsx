import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Check,
  ClipboardList,
  FileText,
  Headphones,
  PhoneCall,
  Sparkles,
  Trophy,
  Upload,
  UserPlus,
} from "lucide-react";
import { requireOrg, getProfile } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { num } from "@/lib/analytics/period";
import { pagePeriod } from "@/lib/analytics/period-server";
import { cn } from "@/lib/utils";
import type { CallStatus } from "@/lib/supabase/database.types";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";

/**
 * The dashboard follows the product's three steps: bring calls in, let Coops prepare them
 * (speaker separation and transcription), and score them against the scorecard and the
 * company's reference documents. Results go to Reports.
 */
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const [{ organization: org, role }, profile] = await Promise.all([
    requireOrg(orgSlug),
    getProfile(),
  ]);
  const firstName = profile?.full_name?.split(" ")[0];
  const supabase = await createClient();
  const period = await pagePeriod();
  const count = (statuses: CallStatus[]) =>
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .in("status", statuses);

  const [
    { count: received },
    { count: preparing },
    { count: scoring },
    { count: scored },
    { count: unscored },
    { count: connections },
    { count: documents },
    { data: scorecard },
    { count: members },
    { data: summary },
    { data: agentStats },
  ] = await Promise.all([
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .neq("status", "uploading"),
    count(["queued", "transcribing"]),
    count(["grading"]),
    count(["scored", "needs_review"]),
    count(["transcribed"]),
    supabase
      .from("phone_connections")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id),
    supabase
      .from("reference_documents")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("active", true),
    supabase
      .from("scorecards")
      .select("id")
      .eq("org_id", org.id)
      .eq("is_default", true)
      .eq("archived", false)
      .maybeSingle(),
    supabase
      .from("org_members")
      .select("user_id", { count: "exact", head: true })
      .eq("org_id", org.id),
    supabase.rpc("analytics_summary", {
      p_org: org.id,
      p_from: period.from,
      p_to: period.to,
      p_agent: null,
    }),
    supabase.rpc("analytics_agents", {
      p_org: org.id,
      p_from: period.from,
      p_to: period.to,
    }),
  ]);

  const s = summary?.[0] as
    | { calls: number; avg_pct: number | null; pass_rate: number | null }
    | undefined;
  const best = (agentStats ?? [])
    .filter((a) => a.agent_id)
    .sort((a, b) => (num(b.avg_pct) ?? -1) - (num(a.avg_pct) ?? -1))[0];
  const { data: bestAgent } = best?.agent_id
    ? await supabase
        .from("agents")
        .select("display_name")
        .eq("id", best.agent_id)
        .maybeSingle()
    : { data: null };

  const base = `/app/${org.slug}`;
  const steps = [
    {
      n: 1,
      icon: Upload,
      title: "Bring calls in",
      body: connections
        ? `${connections} phone system${connections === 1 ? "" : "s"} connected. Calls also arrive by upload.`
        : "Upload recordings or connect your phone system so calls arrive on their own.",
      stat: `${(received ?? 0).toLocaleString("en")} received`,
      done: (received ?? 0) > 0,
      actions: [
        can(role, "calls.upload") && {
          href: `${base}/calls/upload`,
          label: "Upload calls",
        },
        can(role, "integrations.manage") && {
          href: `${base}/settings/connections`,
          label: connections ? "Phone systems" : "Connect phone system",
        },
      ].filter(Boolean) as { href: string; label: string }[],
    },
    {
      n: 2,
      icon: Sparkles,
      title: "Prepared by Coops",
      body: "Each call is split into agent and customer (speaker separation) and transcribed, ready for scoring. This happens on its own.",
      stat: preparing
        ? `${preparing.toLocaleString("en")} in progress`
        : "Nothing waiting",
      done: (received ?? 0) > 0 && !preparing,
      actions: [{ href: `${base}/calls`, label: "See calls" }],
    },
    {
      n: 3,
      icon: ClipboardList,
      title: "Scored and audited",
      body: "The AI audits every call against your scorecard and your reference documents, then sends the results to Reports.",
      stat: [
        `${(scored ?? 0).toLocaleString("en")} scored`,
        scoring ? `${scoring} being scored` : null,
        unscored ? `${unscored} not scored yet` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      done: (scored ?? 0) > 0,
      actions: [{ href: `${base}/reports`, label: "Open reports" }],
    },
  ];

  const setup = [
    {
      icon: ClipboardList,
      title: "Scorecard",
      body: scorecard
        ? "Default scorecard set."
        : "Upload your scorecard, or start from a template.",
      done: !!scorecard,
      href: `${base}/scorecards`,
      cta: scorecard ? "View" : "Add",
      show: true,
    },
    {
      icon: FileText,
      title: "Reference documents",
      body: documents
        ? `${documents} document${documents === 1 ? "" : "s"} used for scoring.`
        : "Upload policies and scripts the AI should audit against.",
      done: (documents ?? 0) > 0,
      href: `${base}/documents`,
      cta: documents ? "Manage" : "Upload",
      show: true,
    },
    {
      icon: PhoneCall,
      title: "Phone system",
      body: connections
        ? "Connected."
        : "Optional: pull calls in automatically.",
      done: (connections ?? 0) > 0,
      href: `${base}/settings/connections`,
      cta: connections ? "Manage" : "Connect",
      show: can(role, "integrations.manage"),
    },
    {
      icon: UserPlus,
      title: "Team",
      body:
        (members ?? 0) > 1
          ? `${members} people. Admins and QA analysts.`
          : "Invite your admins and QA analysts.",
      done: (members ?? 0) > 1,
      href: `${base}/settings/members`,
      cta: "Invite",
      show: can(role, "members.manage"),
    },
  ].filter((x) => x.show);

  const avg = num(s?.avg_pct);
  const pass = num(s?.pass_rate);

  return (
    <>
      <PageHeader
        title={firstName ? `Habari, ${firstName}` : "Dashboard"}
        description={org.name}
      />
      <PageBody className="grid gap-8">
        <section aria-labelledby="flow" className="grid gap-3">
          <h2 id="flow" className="text-muted-foreground text-sm font-medium">
            How your calls move
          </h2>
          <ol className="grid gap-3 lg:grid-cols-3">
            {steps.map((st) => (
              <li
                key={st.n}
                className="bg-card relative grid content-between gap-4 rounded-xl border p-5"
              >
                <div className="grid gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "grid size-7 place-items-center rounded-full text-xs font-medium",
                        st.done
                          ? "bg-pass-soft text-pass"
                          : "bg-muted text-muted-foreground",
                      )}
                      aria-hidden
                    >
                      {st.done ? <Check className="size-3.5" /> : st.n}
                    </span>
                    <h3 className="flex items-center gap-1.5 font-medium">
                      <st.icon
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      {st.title}
                    </h3>
                  </div>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {st.body}
                  </p>
                  <p className="text-sm font-medium tabular-nums">{st.stat}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {st.actions.map((a, i) => (
                    <Button
                      key={a.href}
                      asChild
                      size="sm"
                      variant={i === 0 ? "default" : "outline"}
                    >
                      <Link href={a.href}>{a.label}</Link>
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="month" className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="month"
              className="text-muted-foreground text-sm font-medium"
            >
              Last 30 days
            </h2>
            <Link
              href={`${base}/reports`}
              className="text-brand-ink inline-flex items-center gap-1 text-sm underline-offset-2 hover:underline"
            >
              All reports <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {Number(s?.calls ?? 0) > 0 ? (
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Calls scored"
                value={Number(s?.calls).toLocaleString("en")}
              />
              <Stat
                label="Average score"
                value={avg == null ? "—" : `${avg}%`}
              />
              <Stat label="Pass rate" value={pass == null ? "—" : `${pass}%`} />
              <div className="bg-card rounded-xl border p-4">
                <dt className="text-muted-foreground flex items-center gap-1.5 text-sm">
                  <Trophy className="size-3.5" aria-hidden /> Top score
                </dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">
                  {best ? `${num(best.avg_pct) ?? "—"}%` : "—"}
                </dd>
                <dd className="text-muted-foreground mt-1 truncate text-xs">
                  {bestAgent?.display_name ?? "No agent matched yet"}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="bg-card text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed p-5 text-sm">
              <BarChart3 className="size-4 shrink-0" aria-hidden />
              Scores, the pass rate and your top-scoring agent appear here once
              calls are scored.
            </div>
          )}
        </section>

        <section aria-labelledby="setup" className="grid gap-3">
          <h2 id="setup" className="text-muted-foreground text-sm font-medium">
            Audit setup
          </h2>
          <ul className="bg-card divide-y rounded-xl border">
            {setup.map((x) => (
              <li key={x.title} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full",
                    x.done
                      ? "bg-pass-soft text-pass"
                      : "bg-muted text-muted-foreground",
                  )}
                  aria-hidden
                >
                  {x.done ? (
                    <Check className="size-4" />
                  ) : (
                    <x.icon className="size-4" />
                  )}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm font-medium">{x.title}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {x.body}
                  </span>
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href={x.href}>{x.cta}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>

        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <Headphones className="size-3.5" aria-hidden />
          Transcripts are kept on Coops&rsquo; servers for scoring only and are
          not shown in the app.
        </p>
      </PageBody>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card rounded-xl border p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
