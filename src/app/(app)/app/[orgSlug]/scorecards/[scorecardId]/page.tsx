import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { orgPeople } from "@/lib/reviews/people";
import { orgTimeZone } from "@/lib/analytics/period";
import { allCriteria, definitionSchema } from "@/lib/scorecards/definition";
import { forEveryCall, pickVersion } from "@/lib/scorecards/select";
import { BLANK_DEFINITION } from "@/lib/scorecards/templates";
import { Badge } from "@/components/ui/badge";
import { PageBody } from "@/components/app/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { ScorecardEditor } from "./scorecard-editor";
import { ScopeForm } from "./scope-form";

export const metadata = { title: "Scorecard" };

export default async function ScorecardPage({
  params,
}: {
  params: Promise<{ orgSlug: string; scorecardId: string }>;
}) {
  const { orgSlug, scorecardId } = await params;
  if (!z.string().uuid().safeParse(scorecardId).success) notFound();
  const { organization: org, role } = await requireOrg(orgSlug);
  const supabase = await createClient();
  const { data: card } = await supabase
    .from("scorecards")
    .select("*")
    .eq("id", scorecardId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!card) notFound();

  const [
    { data: versions },
    { data: departments },
    { data: rules },
    { data: recent },
    people,
  ] = await Promise.all([
    supabase
      .from("scorecard_versions")
      .select(
        "id, version, definition, pass_threshold, effective_from, created_at, created_by",
      )
      .eq("scorecard_id", card.id)
      .order("version", { ascending: false })
      .limit(50),
    supabase
      .from("departments")
      .select("id, name")
      .eq("org_id", org.id)
      .order("name"),
    supabase
      .from("compliance_rules")
      .select("id, title, severity, fails_call")
      .eq("org_id", org.id)
      .eq("active", true)
      .order("created_at"),
    supabase
      .from("calls")
      .select("queue")
      .eq("org_id", org.id)
      .not("queue", "is", null)
      .order("created_at", { ascending: false })
      .limit(300),
    orgPeople(org.id),
  ]);

  const canEdit = can(role, "scorecards.manage") && !card.archived;
  const latest =
    versions?.find((v) => v.id === card.current_version_id) ?? versions?.[0];
  const parsed = definitionSchema.safeParse(latest?.definition);
  const now = new Date();
  const inUse = pickVersion(versions ?? [], now);
  const timeZone = orgTimeZone(org.country);
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone,
  });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const knownQueues = [
    ...new Set(
      (recent ?? [])
        .map((c) => c.queue?.trim())
        .filter((q): q is string => !!q),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const activeRules = (rules ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    severity: r.severity,
    failsCall: r.fails_call,
  }));
  const checkedRules = card.compliance_rule_ids.length
    ? activeRules.filter((r) => card.compliance_rule_ids.includes(r.id))
    : activeRules;
  const scheduled = (versions ?? []).filter(
    (v) => inUse && v.version > inUse.version,
  );

  const versionsPanel = (
    <Table label="Versions">
      <THead>
        <tr>
          <TH>Version</TH>
          <TH>Published</TH>
          <TH>By</TH>
          <TH>Used for</TH>
          <TH align="right">Criteria</TH>
          <TH align="right">Pass mark</TH>
          <TH>Status</TH>
        </tr>
      </THead>
      <TBody>
        {(versions ?? []).map((v) => {
          const def = definitionSchema.safeParse(v.definition);
          const isScheduled = inUse ? v.version > inUse.version : false;
          return (
            <TR key={v.id}>
              <TD className="font-medium">v{v.version}</TD>
              <TD className="whitespace-nowrap">
                {dateFmt.format(new Date(v.created_at))}
              </TD>
              <TD className="text-muted-foreground">
                {v.created_by
                  ? (nameOf.get(v.created_by) ?? "Former member")
                  : "—"}
              </TD>
              <TD className="text-muted-foreground">
                {forEveryCall(v.effective_from)
                  ? "Every call"
                  : `Calls from ${dateFmt.format(new Date(v.effective_from))}`}
              </TD>
              <TD align="right">
                {def.success ? allCriteria(def.data).length : "—"}
              </TD>
              <TD align="right">{Number(v.pass_threshold)}%</TD>
              <TD>
                {inUse?.id === v.id ? (
                  <Badge variant="secondary" className="bg-pass-soft text-pass">
                    In use
                  </Badge>
                ) : isScheduled ? (
                  <Badge
                    variant="secondary"
                    className="bg-review-soft text-review"
                  >
                    Scheduled
                  </Badge>
                ) : (
                  <span className="text-muted-foreground text-xs">Earlier</span>
                )}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );

  return (
    <PageBody className="grid max-w-5xl gap-5 pt-6">
      <div className="grid gap-2">
        <Link
          href={`/app/${org.slug}/scorecards`}
          className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden /> QA scorecards
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">{card.name}</h1>
          {card.is_default && <Badge variant="secondary">Default</Badge>}
          {card.archived && <Badge variant="outline">Archived</Badge>}
        </div>
        <p className="text-muted-foreground text-sm">
          {inUse
            ? `Version ${inUse.version} scores new audits`
            : "No version yet"}
          {scheduled.length > 0 &&
            ` · version ${scheduled[0]!.version} starts with calls from ${dateFmt.format(new Date(scheduled[0]!.effective_from))}`}
          {card.archived
            ? " · archived: restore it on the QA scorecards page to edit it."
            : !canEdit
              ? " · only admins and QA leads can edit scorecards."
              : " · publishing creates a new version; calls already scored keep theirs."}
        </p>
      </div>

      <ScorecardEditor
        orgId={org.id}
        scorecardId={card.id}
        canEdit={canEdit}
        initial={{
          name: card.name,
          description: card.description ?? "",
          passThreshold: Number(latest?.pass_threshold ?? 80),
          definition: parsed.success ? parsed.data : BLANK_DEFINITION,
        }}
        nextVersion={(versions?.[0]?.version ?? 0) + 1}
        today={today}
        rules={checkedRules}
        versionCount={versions?.length ?? 0}
        versionsPanel={versionsPanel}
        scopePanel={
          <ScopeForm
            orgId={org.id}
            orgSlug={org.slug}
            scorecardId={card.id}
            canEdit={canEdit}
            isDefault={card.is_default}
            departments={departments ?? []}
            initialDepartmentIds={card.department_ids}
            initialCallTypes={card.call_types}
            knownQueues={knownQueues}
            rules={activeRules}
            initialRuleIds={card.compliance_rule_ids}
          />
        }
      />
    </PageBody>
  );
}
