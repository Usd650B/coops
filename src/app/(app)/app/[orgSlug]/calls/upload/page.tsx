import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowRight,
  AudioLines,
  CalendarClock,
  Hourglass,
  Library,
  PhoneCall,
  UsersRound,
} from "lucide-react";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { PageBody } from "@/components/app/page-header";
import { CallUploader } from "@/components/app/call-uploader";
import { CallFlowSteps } from "@/components/app/call-flow-steps";
import { Button } from "@/components/ui/button";
import { PrepareStep, WAITING } from "./prepare-step";
import { AuditStep } from "./audit-step";

export const metadata = { title: "Audit pipeline" };

const uuid = z.string().uuid();

const DESCRIPTIONS = {
  upload:
    "Add call recordings. They go to encrypted storage, then on to preparation.",
  prepare:
    "Each call is transcribed and its speakers separated into agent and customer. Listen to the recordings while you wait.",
  audit:
    "The AI audits each call against your scorecard and documents only, then it joins the Call library.",
} as const;
const STEP_NO = { upload: 1, prepare: 2, audit: 3 } as const;

function Header({
  step,
  orgSlug,
}: {
  step: keyof typeof DESCRIPTIONS;
  orgSlug: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-6 pb-4 sm:px-6 lg:px-8">
      <div className="grid min-w-0 gap-1">
        <p className="text-muted-foreground text-xs">
          Operations, step {STEP_NO[step]} of 3
        </p>
        <h1 className="font-serif text-[clamp(1.6rem,2.2vw,2rem)] leading-[1.1] tracking-[-0.035em]">
          Audit pipeline
        </h1>
        <p className="text-muted-foreground prose-measure text-sm">
          {DESCRIPTIONS[step]}
        </p>
      </div>
      <Button size="sm" variant="outline" asChild>
        <Link href={`/app/${orgSlug}/calls`}>
          <Library /> Call library
        </Link>
      </Button>
    </div>
  );
}

/**
 * The whole flow for uploaded calls, on one page: Upload, then Preparation, then Audit.
 * `?step=prepare|audit` picks the step; `batch` or `ids` keeps the same calls in view.
 */
export default async function UploadCallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ step?: string; batch?: string; ids?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  const step =
    sp.step === "prepare" || sp.step === "audit" ? sp.step : "upload";
  if (
    step === "upload"
      ? !can(role, "calls.upload")
      : !can(role, "calls.upload") && !can(role, "reviews.score")
  )
    notFound();
  const batch = uuid.safeParse(sp.batch).success ? sp.batch! : null;
  const ids = (sp.ids ?? "")
    .split(",")
    .filter((id) => uuid.safeParse(id).success)
    .slice(0, 200);
  const base = `/app/${org.slug}/calls/upload`;
  if (step === "audit" && !batch && ids.length === 0)
    redirect(`${base}?step=prepare`);
  const query = batch ? `batch=${batch}` : "";

  if (step !== "upload")
    return (
      <>
        <Header step={step} orgSlug={org.slug} />
        <PageBody className="grid gap-5 pt-1">
          <CallFlowSteps current={step} orgSlug={org.slug} query={query} />
          {step === "prepare" ? (
            <PrepareStep
              orgId={org.id}
              orgSlug={org.slug}
              role={role}
              batch={batch}
            />
          ) : (
            <AuditStep
              orgId={org.id}
              orgSlug={org.slug}
              role={role}
              batch={batch}
              ids={ids}
            />
          )}
        </PageBody>
      </>
    );

  const supabase = await createClient();
  const [
    { count: agentCount },
    { count: connectionCount },
    { count: waitingCount },
  ] = await Promise.all([
    supabase
      .from("agents")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("archived", false),
    supabase
      .from("phone_connections")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id),
    // Uploaded calls left in preparation or waiting for the audit.
    supabase
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("source", "upload")
      .in("status", WAITING),
  ]);

  const tips = [
    {
      icon: UsersRound,
      title: "Agents are matched from file names",
      body: agentCount
        ? `${agentCount} agent${agentCount === 1 ? "" : "s"} set up.`
        : "No agents set up yet, so calls arrive unassigned.",
      link: can(role, "agents.manage")
        ? { href: `/app/${org.slug}/settings/agents`, label: "Manage agents" }
        : null,
    },
    {
      icon: PhoneCall,
      title: "Phone system",
      body: connectionCount
        ? `${connectionCount} connected, so its calls arrive without uploading.`
        : "Connect Amazon Connect or Genesys Cloud and calls arrive on their own.",
      link: can(role, "integrations.manage")
        ? {
            href: `/app/${org.slug}/settings/connections`,
            label: connectionCount
              ? "Manage phone systems"
              : "Connect a phone system",
          }
        : null,
    },
    {
      icon: CalendarClock,
      title: "Call time from the file name",
      body: "Dates such as 20261201_143005 in a file name are read as the call time.",
      link: null,
    },
    {
      icon: AudioLines,
      title: "Stereo gives the cleanest split",
      body: "Agent and caller on separate channels separate best into speakers.",
      link: null,
    },
  ];

  return (
    <>
      <Header step="upload" orgSlug={org.slug} />
      <PageBody className="grid gap-5 pt-1">
        <CallFlowSteps current="upload" orgSlug={org.slug} />
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="grid min-w-0 gap-4">
            {(waitingCount ?? 0) > 0 && (
              <div className="bg-brand-soft/50 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
                <p className="flex items-center gap-2">
                  <Hourglass
                    className="text-brand-ink size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-medium">
                      {waitingCount} uploaded call
                      {waitingCount === 1 ? " is" : "s are"}
                    </strong>{" "}
                    still in preparation or waiting for the audit.
                  </span>
                </p>
                <Button size="sm" asChild>
                  <Link href={`${base}?step=prepare`}>
                    Continue <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}
            <section className="bg-card rounded-xl border p-4 sm:p-5">
              <CallUploader orgId={org.id} orgSlug={org.slug} />
            </section>
          </div>
          <aside
            aria-label="Before you upload"
            className="bg-card grid gap-4 rounded-xl border p-4 lg:sticky lg:top-20"
          >
            <h2 className="text-[0.9375rem] font-medium">Before you upload</h2>
            <ul className="grid gap-4">
              {tips.map((t) => (
                <li key={t.title} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg"
                  >
                    <t.icon className="size-4" />
                  </span>
                  <div className="grid min-w-0 gap-0.5 text-sm">
                    <p className="font-medium">{t.title}</p>
                    <p className="text-muted-foreground">{t.body}</p>
                    {t.link && (
                      <Link
                        href={t.link.href}
                        className="text-brand-ink w-fit underline-offset-2 hover:underline"
                      >
                        {t.link.label}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </PageBody>
    </>
  );
}
