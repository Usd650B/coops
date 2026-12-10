import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { CallUploader } from "@/components/app/call-uploader";
import { CallFlowSteps } from "@/components/app/call-flow-steps";

export const metadata = { title: "Upload calls" };

export default async function UploadCallsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "calls.upload")) notFound();

  const supabase = await createClient();
  const [{ count: agentCount }, { count: connectionCount }] = await Promise.all(
    [
      supabase
        .from("agents")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id)
        .eq("archived", false),
      supabase
        .from("phone_connections")
        .select("id", { count: "exact", head: true })
        .eq("org_id", org.id),
    ],
  );

  return (
    <>
      <PageHeader
        title="Upload calls"
        description="Step 1 of 3: upload. Recordings go to encrypted storage. Next you go to preparation, where speakers are separated and the call is transcribed and you can listen to it, and then to the audit."
      />
      <PageBody className="grid max-w-4xl gap-6">
        <CallFlowSteps current="upload" orgSlug={org.slug} />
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
