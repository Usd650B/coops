import Link from "next/link";
import { ClipboardList, FileText } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/calls/files";
import { MAX_REFERENCE_CHARS } from "@/lib/grading/references";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { DocumentRowActions, UploadDocumentForm } from "./document-forms";

export const metadata = { title: "Reference documents" };

const TYPE_LABEL = {
  pdf: "PDF",
  docx: "Word",
  xlsx: "Excel",
  csv: "CSV",
  txt: "Text",
  md: "Text",
} as const;

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Africa/Nairobi",
});

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const canEditDocs = can(role, "documents.manage");
  const supabase = await createClient();

  const { data: docs } = await supabase
    .from("reference_documents")
    .select(
      "id, title, file_name, file_type, size_bytes, char_count, active, created_at, content",
    )
    .eq("org_id", org.id)
    .order("created_at", { ascending: false });

  const activeChars = (docs ?? [])
    .filter((d) => d.active)
    .reduce((n, d) => n + d.char_count, 0);

  return (
    <>
      <PageHeader
        title="Reference documents"
        description="Policies, call scripts, product sheets, price lists and QA guides, as PDF, Word, Excel or CSV. The AI checks what agents say against them when it scores a call."
        actions={
          <Button asChild variant="outline">
            <Link href={`/app/${org.slug}/scorecards`}>
              <ClipboardList aria-hidden /> QA scorecards
            </Link>
          </Button>
        }
      />
      <PageBody className="grid max-w-4xl gap-6">
        <section className="grid gap-4" aria-label="Reference documents">
          {canEditDocs && <UploadDocumentForm orgId={org.id} />}
          {activeChars > MAX_REFERENCE_CHARS && (
            <p className="bg-review-soft text-review rounded-lg px-3 py-2 text-sm">
              Your active documents add up to {activeChars.toLocaleString("en")}{" "}
              characters. The AI reads the first{" "}
              {MAX_REFERENCE_CHARS.toLocaleString("en")}, newest documents
              first. Turn off the ones that matter least.
            </p>
          )}
          {docs?.length ? (
            <ul className="bg-card divide-y rounded-lg border">
              {docs.map((d) => (
                <li key={d.id} className="grid gap-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 gap-1">
                      <p className="flex items-center gap-2 font-medium">
                        <FileText
                          className="text-muted-foreground size-4 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{d.title}</span>
                        {d.active ? (
                          <Badge
                            variant="secondary"
                            className="bg-pass-soft text-pass"
                          >
                            Used for scoring
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Off</Badge>
                        )}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {TYPE_LABEL[d.file_type]} · {formatBytes(d.size_bytes)}{" "}
                        · {d.char_count.toLocaleString("en")} characters · Added{" "}
                        {dateFmt.format(new Date(d.created_at))}
                      </p>
                    </div>
                    {canEditDocs && (
                      <DocumentRowActions
                        id={d.id}
                        title={d.title}
                        active={d.active}
                      />
                    )}
                  </div>
                  <details className="text-sm">
                    <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                      Show the text the AI reads
                    </summary>
                    <pre className="bg-muted mt-2 max-h-72 overflow-auto rounded-lg p-3 font-sans text-xs whitespace-pre-wrap">
                      {d.content.slice(0, 4000)}
                      {d.content.length > 4000 ? "\n…" : ""}
                    </pre>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={FileText}
              title="No reference documents yet"
              description="Optional, but recommended. Without them the AI scores from the scorecard alone."
            />
          )}
        </section>
      </PageBody>
    </>
  );
}
