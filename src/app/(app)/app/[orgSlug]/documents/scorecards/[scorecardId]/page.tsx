import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { definitionSchema } from "@/lib/scorecards/definition";
import { BLANK_DEFINITION } from "@/lib/scorecards/templates";
import { ScorecardBuilder } from "./scorecard-builder";

export const metadata = { title: "Edit scorecard" };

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
  const { data: versions } = await supabase
    .from("scorecard_versions")
    .select("id, version, definition, pass_threshold, created_at")
    .eq("scorecard_id", card.id)
    .order("version", { ascending: false })
    .limit(20);
  const current =
    versions?.find((v) => v.id === card.current_version_id) ?? versions?.[0];
  const parsed = definitionSchema.safeParse(current?.definition);

  return (
    <div className="grid max-w-5xl gap-4 px-6 py-8 lg:px-10">
      <Link
        href={`/app/${org.slug}/documents`}
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" /> Documents
      </Link>
      <ScorecardBuilder
        orgId={org.id}
        scorecardId={card.id}
        canEdit={can(role, "scorecards.manage") && !card.archived}
        archived={card.archived}
        isDefault={card.is_default}
        initial={{
          name: card.name,
          description: card.description ?? "",
          passThreshold: Number(current?.pass_threshold ?? 80),
          definition: parsed.success ? parsed.data : BLANK_DEFINITION,
        }}
        versions={(versions ?? []).map((v) => ({
          version: v.version,
          createdAt: v.created_at,
        }))}
        currentVersion={current?.version ?? 1}
      />
    </div>
  );
}
