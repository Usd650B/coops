import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { CallUploader } from "@/components/app/call-uploader";
import { CallFlowSteps } from "@/components/app/call-flow-steps";
import { Button } from "@/components/ui/button";
import { PrepareStep, WAITING } from "./prepare-step";
import { AuditStep } from "./audit-step";

export const metadata = { title: "Audit pipeline" };

const uuid = z.string().uuid();

const DESCRIPTIONS = {
  upload:
    "Step 1 of 3, uploading: add the call recordings. They go to encrypted storage, then on to preparation.",
  prepare:
    "Step 2 of 3, preparation: each call is transcribed and its speakers separated (agent and customer). Listen to the recordings while you wait.",
  audit:
    "Step 3 of 3, scoring and call analysis: the AI audits each call against your scorecard and documents only, then it joins the Call library.",
} as const;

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
        <PageHeader title="Audit pipeline" description={DESCRIPTIONS[step]} />
        <PageBody className="grid max-w-4xl gap-6">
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

  return (
    <>
      <PageHeader title="Audit pipeline" description={DESCRIPTIONS.upload} />
      <PageBody className="grid max-w-4xl gap-6">
        <CallFlowSteps current="upload" orgSlug={org.slug} />
        {(waitingCount ?? 0) > 0 && (
          <div className="bg-accent text-accent-foreground flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm">
            <p>
              <strong className="font-medium">
                {waitingCount} uploaded call
                {waitingCount === 1 ? " is" : "s are"} still in preparation or
                waiting for the audit.
              </strong>
            </p>
            <Button size="sm" asChild>
              <Link href={`${base}?step=prepare`}>
                Continue <ArrowRight />
              </Link>
            </Button>
          </div>
        )}
        <CallUploader orgId={org.id} orgSlug={org.slug} />
        <aside className="text-muted-foreground grid gap-2 text-sm">
          <p>
            <strong className="text-foreground font-medium">
              Agents are matched from file names.
            </strong>{" "}
            {agentCount
              ? `${agentCount} agent${agentCount === 1 ? "" : "s"} set up. `
              : "No agents set up yet, so calls arrive unassigned. "}
            {can(role, "agents.manage") && (
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={`/app/${org.slug}/settings/agents`}
              >
                Manage agents
              </Link>
            )}
          </p>
          <p>
            <strong className="text-foreground font-medium">
              Phone system.
            </strong>{" "}
            {connectionCount
              ? `${connectionCount} connected, so its calls arrive without uploading. `
              : "Connect Amazon Connect or Genesys Cloud and calls arrive on their own. "}
            {can(role, "integrations.manage") && (
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={`/app/${org.slug}/settings/connections`}
              >
                {connectionCount
                  ? "Manage phone systems"
                  : "Connect a phone system"}
              </Link>
            )}
          </p>
          <p>
            Dates in file names such as 20261201_143005 are read as the call
            time. Stereo files with agent and caller on separate channels give
            the cleanest speaker separation.
          </p>
        </aside>
      </PageBody>
    </>
  );
}
