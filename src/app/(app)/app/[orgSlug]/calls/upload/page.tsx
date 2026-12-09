import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { CallUploader } from "@/components/app/call-uploader";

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
  const [{ count: agentCount }, { count: termCount }] = await Promise.all([
    supabase
      .from("agents")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id)
      .eq("archived", false),
    supabase
      .from("custom_vocabulary")
      .select("id", { count: "exact", head: true })
      .eq("org_id", org.id),
  ]);

  return (
    <>
      <PageHeader
        title="Upload calls"
        description="Recordings go straight to encrypted storage and are transcribed in the background."
      />
      <PageBody className="grid max-w-4xl gap-6">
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
              Custom vocabulary
            </strong>{" "}
            helps with product names and local terms.{" "}
            {termCount
              ? `${termCount} term${termCount === 1 ? "" : "s"} in use. `
              : ""}
            {can(role, "vocabulary.manage") && (
              <Link
                className="text-brand-ink underline-offset-2 hover:underline"
                href={`/app/${org.slug}/settings/vocabulary`}
              >
                Edit vocabulary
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
