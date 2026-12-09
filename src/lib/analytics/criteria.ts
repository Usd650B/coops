import "server-only";
import { createClient } from "@/lib/supabase/server";
import { definitionSchema } from "@/lib/scorecards/definition";

export type CriterionInfo = { label: string; section: string; critical: boolean };

/**
 * Names for every criterion key the organization's scorecards have used, newest wording
 * winning, so reports can name criteria scored under older scorecard versions too.
 */
export async function criterionInfo(orgId: string): Promise<Map<string, CriterionInfo>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("scorecard_versions")
    .select("definition, created_at")
    .eq("org_id", orgId)
    .order("created_at")
    .limit(500);
  const out = new Map<string, CriterionInfo>();
  for (const v of data ?? []) {
    const def = definitionSchema.safeParse(v.definition);
    if (!def.success) continue;
    for (const section of def.data.sections)
      for (const c of section.criteria)
        out.set(c.key, { label: c.label, section: section.title, critical: c.critical });
  }
  return out;
}

export function criterionLabel(info: Map<string, CriterionInfo>, key: string) {
  return info.get(key)?.label ?? key.replace(/_/g, " ");
}
