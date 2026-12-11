import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { loadCallAudit } from "@/lib/calls/call-audit";
import { CallAuditWorkspace } from "./workspace";

export const metadata = { title: "Call audit" };

/** Loads one call's audit, as the signed-in member may see it, for the workspace. */
export default async function CallPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; callId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orgSlug, callId }, sp] = await Promise.all([params, searchParams]);
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();

  const supabase = await createClient();
  const [audit, { data: agents }] = await Promise.all([
    loadCallAudit(supabase, org.id, callId, {
      readAuditLog: role === "owner" || role === "admin",
    }),
    can(role, "calls.upload")
      ? supabase
          .from("agents")
          .select("id, display_name")
          .eq("org_id", org.id)
          .eq("archived", false)
          .order("display_name")
      : Promise.resolve({ data: null }),
  ]);
  if (!audit) notFound();
  return (
    <CallAuditWorkspace
      audit={audit}
      org={org}
      role={role}
      agents={agents}
      search={sp}
    />
  );
}
