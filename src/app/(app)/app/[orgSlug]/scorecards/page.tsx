import Link from "next/link";
import { ClipboardList, FileText } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { orgTimeZone } from "@/lib/analytics/period";
import { allCriteria, definitionSchema } from "@/lib/scorecards/definition";
import { forEveryCall, pickVersion } from "@/lib/scorecards/select";
import { TEMPLATES } from "@/lib/scorecards/templates";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/app/data-table";
import { UploadScorecardDialog } from "./scorecard-upload";
import { NewScorecardDialog, ScorecardMenu } from "./scorecard-list-actions";
import { ReferenceDocuments } from "../documents/reference-documents";

export const metadata = { title: "Scorecard & SOPs" };

export default async function ScorecardsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const canEdit = can(role, "scorecards.manage");
  const supabase = await createClient();

  const [
    { data: cards },
    { data: versions },
    { data: departments },
    { data: rules },
  ] = await Promise.all([
    supabase
      .from("scorecards")
      .select(
        "id, name, description, is_default, archived, current_version_id, department_ids, call_types, compliance_rule_ids, updated_at",
      )
      .eq("org_id", org.id)
      .order("name"),
    supabase
      .from("scorecard_versions")
      .select("id, scorecard_id, version, effective_from, created_at")
      .eq("org_id", org.id)
      .order("version", { ascending: false })
      .limit(1000),
    supabase.from("departments").select("id, name").eq("org_id", org.id),
    supabase
      .from("compliance_rules")
      .select("id")
      .eq("org_id", org.id)
      .eq("active", true),
  ]);

  const latestIds = (cards ?? [])
    .map((c) => c.current_version_id)
    .filter((id): id is string => Boolean(id));
  const { data: latest } = latestIds.length
    ? await supabase
        .from("scorecard_versions")
        .select("id, definition, pass_threshold")
        .in("id", latestIds)
    : { data: [] };
  const latestById = new Map((latest ?? []).map((v) => [v.id, v]));
  const deptName = new Map((departments ?? []).map((d) => [d.id, d.name]));
  const activeRules = new Set((rules ?? []).map((r) => r.id));
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: orgTimeZone(org.country),
  });
  const now = new Date();

  const rows = (cards ?? []).map((card) => {
    const own = (versions ?? []).filter((v) => v.scorecard_id === card.id);
    const inUse = pickVersion(own, now);
    const newest = own[0];
    const scheduled =
      newest && inUse && newest.version > inUse.version ? newest : null;
    const v = card.current_version_id
      ? latestById.get(card.current_version_id)
      : undefined;
    const parsed = definitionSchema.safeParse(v?.definition);
    const criteria = parsed.success ? allCriteria(parsed.data) : [];
    const ruleCount = card.compliance_rule_ids.length
      ? card.compliance_rule_ids.filter((id) => activeRules.has(id)).length
      : activeRules.size;
    const scope = [
      ...card.department_ids.map(
        (id) => deptName.get(id) ?? "Removed department",
      ),
      ...card.call_types,
    ];
    return {
      card,
      inUse,
      scheduled,
      criteria: criteria.length,
      critical: criteria.filter((c) => c.critical).length,
      passMark: v ? Number(v.pass_threshold) : null,
      ruleCount,
      allRules: card.compliance_rule_ids.length === 0,
      scope,
    };
  });
  const active = rows
    .filter((r) => !r.card.archived)
    .sort((a, b) => Number(b.card.is_default) - Number(a.card.is_default));
  const archived = rows.filter((r) => r.card.archived);

  const templates = TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    criteria: allCriteria(t.definition).length,
  }));

  return (
    <>
      <PageHeader
        title="Scorecard & SOPs"
        description="Everything the AI scores calls against: your scorecards, and your knowledge base, SOPs, scripts and policies. The AI uses only what is here."
        actions={
          canEdit && (
            <>
              <UploadScorecardDialog
                orgId={org.id}
                orgSlug={org.slug}
                hasScorecards={active.length > 0}
              />
              <NewScorecardDialog
                orgId={org.id}
                orgSlug={org.slug}
                templates={templates}
              />
            </>
          )
        }
      />
      <PageBody className="grid gap-6">
        <section
          aria-labelledby="standard-heading"
          className="bg-accent text-accent-foreground grid gap-1 rounded-lg px-4 py-3 text-sm"
        >
          <h2 id="standard-heading" className="font-medium">
            Scored on your documents only
          </h2>
          <p>
            The AI judges each call against the scorecard and the documents
            below, and nothing else: it adds no requirements and no facts of its
            own. Each criterion shows the document it relied on. When they
            don&apos;t settle a point, the call is marked for a person to check.
          </p>
        </section>

        <h2 className="-mb-3 text-base font-semibold">Scorecards</h2>
        {active.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No scorecards yet"
            description={
              canEdit
                ? "Calls can't be audited until a scorecard exists. Upload the one your QA team already uses, or start from a template."
                : "Calls can't be audited until a scorecard exists. Ask an admin or QA lead to add one."
            }
          />
        ) : (
          <Table label="Scorecards">
            <THead>
              <tr>
                <TH>Scorecard</TH>
                <TH>Applies to</TH>
                <TH align="right">Criteria</TH>
                <TH align="right">Pass mark</TH>
                <TH>Compliance checks</TH>
                <TH>Version</TH>
                <TH>Updated</TH>
                {canEdit && (
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {active.map((r) => (
                <TR key={r.card.id}>
                  <TD className="max-w-80">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/app/${org.slug}/scorecards/${r.card.id}`}
                        className="truncate font-medium hover:underline"
                      >
                        {r.card.name}
                      </Link>
                      {r.card.is_default && (
                        <Badge variant="secondary">Default</Badge>
                      )}
                    </div>
                    {r.card.description && (
                      <p className="text-muted-foreground mt-0.5 truncate text-xs">
                        {r.card.description}
                      </p>
                    )}
                  </TD>
                  <TD className="text-muted-foreground max-w-56">
                    {r.scope.length ? (
                      <span className="line-clamp-2">{r.scope.join(", ")}</span>
                    ) : r.card.is_default ? (
                      "Every call no other scorecard covers"
                    ) : (
                      "All calls"
                    )}
                  </TD>
                  <TD align="right">
                    {r.criteria}
                    {r.critical > 0 && (
                      <span className="text-alert block text-xs">
                        {r.critical} critical
                      </span>
                    )}
                  </TD>
                  <TD align="right">
                    {r.passMark == null ? "—" : `${r.passMark}%`}
                  </TD>
                  <TD className="text-muted-foreground whitespace-nowrap">
                    {r.allRules
                      ? `All active rules (${r.ruleCount})`
                      : `${r.ruleCount} selected ${r.ruleCount === 1 ? "rule" : "rules"}`}
                  </TD>
                  <TD className="whitespace-nowrap">
                    {r.inUse ? `v${r.inUse.version}` : "—"}
                    {r.scheduled && (
                      <span className="text-review block text-xs">
                        v{r.scheduled.version} from{" "}
                        {forEveryCall(r.scheduled.effective_from)
                          ? "now"
                          : dateFmt.format(
                              new Date(r.scheduled.effective_from),
                            )}
                      </span>
                    )}
                  </TD>
                  <TD className="text-muted-foreground whitespace-nowrap">
                    {dateFmt.format(new Date(r.card.updated_at))}
                  </TD>
                  {canEdit && (
                    <TD className="w-10">
                      <ScorecardMenu
                        orgId={org.id}
                        id={r.card.id}
                        name={r.card.name}
                        isDefault={r.card.is_default}
                        archived={false}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        )}

        {archived.length > 0 && (
          <details className="text-sm">
            <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer">
              Archived scorecards ({archived.length})
            </summary>
            <ul className="bg-card mt-2 divide-y rounded-lg border">
              {archived.map((r) => (
                <li
                  key={r.card.id}
                  className="flex items-center gap-3 px-4 py-2.5"
                >
                  <Link
                    href={`/app/${org.slug}/scorecards/${r.card.id}`}
                    className="min-w-0 flex-1 truncate hover:underline"
                  >
                    {r.card.name}
                  </Link>
                  <span className="text-muted-foreground text-xs">
                    {r.criteria} criteria
                  </span>
                  {canEdit && (
                    <ScorecardMenu
                      orgId={org.id}
                      id={r.card.id}
                      name={r.card.name}
                      isDefault={false}
                      archived
                    />
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="grid gap-4">
          <section className="grid content-start gap-1.5 rounded-lg border px-4 py-3">
            <h2 className="text-sm font-medium">
              Which scorecard scores a call
            </h2>
            <p className="text-muted-foreground text-sm">
              The most specific one: a scorecard limited to the agent&apos;s
              department and the call type comes first, then one limited to
              either, then the default. Each scorecard&apos;s compliance checks
              run on the calls it scores.{" "}
              <Link
                href={`/app/${org.slug}/help`}
                className="text-foreground underline-offset-4 hover:underline"
              >
                How scoring works
              </Link>
            </p>
          </section>
        </div>

        <section
          id="documents"
          aria-labelledby="documents-heading"
          className="grid scroll-mt-20 gap-3"
        >
          <div className="grid gap-0.5">
            <h2
              id="documents-heading"
              className="flex items-center gap-2 text-base font-semibold"
            >
              <FileText className="text-muted-foreground size-4" aria-hidden />
              Knowledge base, SOPs and other documents
            </h2>
            <p className="text-muted-foreground text-sm">
              Policies, procedures, call scripts, product sheets, price lists
              and QA guides, as PDF, Word, Excel or CSV. The AI checks what
              agents say against them.
            </p>
          </div>
          <ReferenceDocuments
            orgId={org.id}
            canEdit={can(role, "documents.manage")}
          />
        </section>
      </PageBody>
    </>
  );
}
