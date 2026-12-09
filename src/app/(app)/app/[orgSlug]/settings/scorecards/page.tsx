import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/app/page-header";
import { definitionSchema, allCriteria } from "@/lib/scorecards/definition";
import { TEMPLATES } from "@/lib/scorecards/templates";
import { NewScorecard, ScorecardRowActions } from "./scorecard-buttons";

export const metadata = { title: "Scorecards" };

export default async function ScorecardsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const canEdit = can(role, "scorecards.manage");
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("scorecards")
    .select("*")
    .eq("org_id", org.id)
    .order("is_default", { ascending: false })
    .order("created_at");
  const versionIds = (rows ?? [])
    .map((c) => c.current_version_id)
    .filter((v): v is string => !!v);
  const { data: versions } = versionIds.length
    ? await supabase
        .from("scorecard_versions")
        .select("id, version, definition, pass_threshold")
        .in("id", versionIds)
    : { data: [] };
  const byId = new Map((versions ?? []).map((v) => [v.id, v]));
  const cards = (rows ?? []).map((c) => ({
    ...c,
    version: c.current_version_id ? byId.get(c.current_version_id) : undefined,
  }));

  const active = cards.filter((c) => !c.archived);
  const archived = cards.filter((c) => c.archived);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Scorecards</CardTitle>
          <CardDescription>
            Every audited call is graded against the default scorecard. Each
            save creates a new version; calls already scored keep the version
            they were graded with.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {active.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No scorecard yet"
              description={
                canEdit
                  ? "Start from a template and adapt it, or build your own. Calls are not graded until you have one."
                  : "An owner, admin or QA lead needs to set one up before calls are graded."
              }
            />
          ) : (
            <ul className="divide-y rounded-lg border">
              {active.map((c) => {
                const def = definitionSchema.safeParse(c.version?.definition);
                const count = def.success ? allCriteria(def.data).length : 0;
                const critical = def.success
                  ? allCriteria(def.data).filter((x) => x.critical).length
                  : 0;
                return (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center gap-3 px-4 py-3"
                  >
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/app/${org.slug}/settings/scorecards/${c.id}`}
                          className="font-medium hover:underline"
                        >
                          {c.name}
                        </Link>
                        {c.is_default && <Badge variant="secondary">Default</Badge>}
                      </div>
                      <p className="text-muted-foreground text-xs">
                        Version {c.version?.version ?? "–"} · {count} criteria
                        {critical ? ` · ${critical} critical` : ""} · pass at{" "}
                        {Number(c.version?.pass_threshold ?? 0)}%
                      </p>
                    </div>
                    {canEdit && (
                      <ScorecardRowActions
                        orgId={org.id}
                        id={c.id}
                        isDefault={c.is_default}
                        archived={false}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {canEdit && (
            <NewScorecard
              orgId={org.id}
              slug={org.slug}
              templates={TEMPLATES.map((t) => ({
                id: t.id,
                name: t.name,
                description: t.description,
              }))}
            />
          )}
        </CardContent>
      </Card>

      {archived.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Archived</CardTitle>
            <CardDescription>
              Archived scorecards are not used for new calls. Past scores are
              kept.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {archived.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <Link
                    href={`/app/${org.slug}/settings/scorecards/${c.id}`}
                    className="text-muted-foreground flex-1 hover:underline"
                  >
                    {c.name}
                  </Link>
                  {canEdit && (
                    <ScorecardRowActions
                      orgId={org.id}
                      id={c.id}
                      isDefault={false}
                      archived
                    />
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
