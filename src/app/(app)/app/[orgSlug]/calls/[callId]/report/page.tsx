import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, Lock } from "lucide-react";
import { getProfile, requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { loadCallAudit } from "@/lib/calls/call-audit";
import { EmptyState, PageBody } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { PrintReportButton } from "./print-button";
import { CallReportDocument } from "./report-document";

export const metadata = { title: "Call audit report" };

/** Loads a scored call's audit for its printable report (exports only). */
export default async function CallReportPage({
  params,
}: {
  params: Promise<{ orgSlug: string; callId: string }>;
}) {
  const { orgSlug, callId } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();
  const callHref = `/app/${org.slug}/calls/${callId}`;
  const back = (
    <Button asChild size="sm" variant="outline">
      <Link href={callHref}>Back to the call</Link>
    </Button>
  );

  if (!can(role, "exports.create"))
    return (
      <PageBody>
        <EmptyState
          icon={Lock}
          title="You can't export call reports"
          description="Owners, admins, QA leads and supervisors can print or save a call's report."
          action={back}
        />
      </PageBody>
    );

  const supabase = await createClient();
  const [audit, profile] = await Promise.all([
    loadCallAudit(supabase, org.id, callId, {
      readAuditLog: role === "owner" || role === "admin",
    }),
    getProfile(),
  ]);
  if (!audit) notFound();
  const { call, evaluation } = audit;
  const scored =
    (call.status === "scored" || call.status === "needs_review") &&
    evaluation !== null;
  if (!scored || !evaluation)
    return (
      <PageBody>
        <EmptyState
          icon={FileText}
          title="No report yet"
          description="A call's report is ready once the call has been scored."
          action={back}
        />
      </PageBody>
    );

  return (
    <PageBody className="grid gap-4 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={callHref}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-3.5" /> Back to the call
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground text-xs">
            Printing or saving this report is recorded in the call&apos;s
            history.
          </p>
          <PrintReportButton callId={call.id} />
        </div>
      </div>

      <CallReportDocument
        audit={audit}
        org={org}
        role={role}
        preparedBy={profile?.full_name ?? null}
      />
    </PageBody>
  );
}
