import { FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/calls/files";
import { MAX_REFERENCE_CHARS } from "@/lib/grading/references";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/app/page-header";
import type { DocumentCategory } from "@/lib/documents/categories";
import { cn } from "@/lib/utils";
import { DocumentRowActions, UploadDocumentForm } from "./document-forms";

const kChars = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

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

/**
 * The organization's reference documents (knowledge base, SOPs, scripts, policies, price lists):
 * the upload form for people who manage them, and each document with the text the AI reads.
 */
export async function ReferenceDocuments({
  orgId,
  canEdit: canEditDocs,
  category,
  compact = false,
}: {
  orgId: string;
  canEdit: boolean;
  /** Only documents of this kind; uploads are filed under it. */
  category?: DocumentCategory;
  /** A short list of file pills with a one-line upload, for the script cards. */
  compact?: boolean;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("reference_documents")
    .select(
      "id, title, file_name, file_type, size_bytes, char_count, active, created_at, content",
    )
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });
  if (category) query = query.eq("category", category);
  const { data: docs } = await query;

  if (compact)
    return (
      <div className="grid gap-3">
        {docs?.length ? (
          <ul className="grid gap-1.5">
            {docs.map((d) => (
              <li
                key={d.id}
                className="bg-muted/50 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileText
                    className="text-muted-foreground size-3.5 shrink-0"
                    aria-hidden
                  />
                  <span
                    className={cn(
                      "truncate",
                      d.char_count === 0 && "text-alert line-through",
                      !d.active && "text-muted-foreground",
                    )}
                    title={
                      d.char_count === 0
                        ? "No readable text was found in this file"
                        : d.title
                    }
                  >
                    {d.title}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {kChars(d.char_count)}
                  </span>
                </span>
                {canEditDocs && (
                  <DocumentRowActions
                    id={d.id}
                    title={d.title}
                    active={d.active}
                    compact
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">No file yet.</p>
        )}
        {canEditDocs && (
          <UploadDocumentForm orgId={orgId} category={category} compact />
        )}
      </div>
    );

  const activeChars = (docs ?? [])
    .filter((d) => d.active)
    .reduce((n, d) => n + d.char_count, 0);

  return (
    <div className="grid gap-4">
      {canEditDocs && <UploadDocumentForm orgId={orgId} category={category} />}
      {activeChars > MAX_REFERENCE_CHARS && (
        <p className="bg-review-soft text-review rounded-lg px-3 py-2 text-sm">
          Your active documents add up to {activeChars.toLocaleString("en")}{" "}
          characters. The AI reads the first{" "}
          {MAX_REFERENCE_CHARS.toLocaleString("en")}, newest documents first.
          Turn off the ones that matter least.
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
                    {TYPE_LABEL[d.file_type]} · {formatBytes(d.size_bytes)} ·{" "}
                    {d.char_count.toLocaleString("en")} characters · Added{" "}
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
          title="No documents yet"
          description="Upload your procedures, product sheets and policies. Until then the AI scores from the scorecard alone."
        />
      )}
    </div>
  );
}
