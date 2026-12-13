import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { VocabularyForm, VocabularyTerm } from "./vocabulary-forms";

export const metadata = { title: "Vocabulary" };

export default async function VocabularyPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "vocabulary.manage")) notFound();

  const supabase = await createClient();
  const { data: terms } = await supabase
    .from("custom_vocabulary")
    .select("id, term, category")
    .eq("org_id", org.id)
    .order("term");

  return (
    <>
      <SettingsHeader title="Vocabulary" description="Product names and terms your callers use, so transcripts spell them right." />
    <div className="grid gap-6">
      <Panel>
        <PanelHeader>
          <PanelTitle>Custom vocabulary</PanelTitle>
          <PanelDescription>
            Product names, branch names and local terms that speech recognition
            might otherwise get wrong, such as M-Pesa, Tigo Pesa or your
            bank&apos;s account types. Terms apply to calls transcribed from now
            on. Up to 200 terms, each up to six words.
          </PanelDescription>
        </PanelHeader>
        <PanelContent>
          <VocabularyForm orgId={org.id} />
        </PanelContent>
      </Panel>

      <section aria-labelledby="terms-heading" className="grid gap-3">
        <h2 id="terms-heading" className="font-medium">
          Terms{" "}
          <span className="text-muted-foreground font-normal">
            ({terms?.length ?? 0} of 200)
          </span>
        </h2>
        {terms?.length ? (
          <ul className="flex flex-wrap gap-2">
            {terms.map((t) => (
              <VocabularyTerm key={t.id} orgId={org.id} term={t} />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No terms yet.</p>
        )}
      </section>
    </div>
    </>
  );
}
