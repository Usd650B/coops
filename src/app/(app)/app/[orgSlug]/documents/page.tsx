import Link from "next/link";
import { ClipboardList, FileText, Pencil } from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/calls/files";
import { MAX_REFERENCE_CHARS } from "@/lib/grading/references";
import {
  allCriteria,
  definitionSchema,
  type Definition,
} from "@/lib/scorecards/definition";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageBody, PageHeader } from "@/components/app/page-header";
import { DocumentRowActions, UploadDocumentForm } from "./document-forms";
import { UploadScorecardForm } from "./scorecard-upload";
import { ScorecardRowActions } from "./scorecard-buttons";

export const metadata = { title: "Documents" };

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

function SectionTitle({
  step,
  title,
  description,
  required,
}: {
  step: number;
  title: string;
  description: string;
  required?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold">
        {step}
      </span>
      <div className="grid gap-1">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
          {title}
          {required && (
            <Badge variant="outline" className="font-normal">
              Required
            </Badge>
          )}
        </h2>
        <p className="text-muted-foreground prose-measure text-sm">
          {description}
        </p>
      </div>
    </div>
  );
}

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const canEditScorecard = can(role, "scorecards.manage");
  const canEditDocs = can(role, "documents.manage");
  const supabase = await createClient();

  const [{ data: cards }, { data: docs }] = await Promise.all([
    supabase
      .from("scorecards")
      .select("id, name, is_default, archived, current_version_id, created_at")
      .eq("org_id", org.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("reference_documents")
      .select(
        "id, title, file_name, file_type, size_bytes, char_count, active, created_at, content",
      )
      .eq("org_id", org.id)
      .order("created_at", { ascending: false }),
  ]);

  const current = (cards ?? []).find((c) => c.is_default && !c.archived);
  const others = (cards ?? []).filter((c) => c.id !== current?.id);
  const { data: version } = current?.current_version_id
    ? await supabase
        .from("scorecard_versions")
        .select("version, definition, pass_threshold")
        .eq("id", current.current_version_id)
        .maybeSingle()
    : { data: null };
  const parsed = definitionSchema.safeParse(version?.definition);
  const definition: Definition | null = parsed.success ? parsed.data : null;
  const checks = definition ? allCriteria(definition) : [];

  const activeChars = (docs ?? [])
    .filter((d) => d.active)
    .reduce((n, d) => n + d.char_count, 0);

  return (
    <>
      <PageHeader
        title="Documents"
        description="Upload your scorecard and the documents your QA team audits against, as spreadsheets or PDFs. The AI scores every call against them."
      />
      <PageBody className="grid max-w-4xl gap-10">
        {/* 1. Scorecard */}
        <section className="grid gap-4" aria-labelledby="scorecard-heading">
          <div id="scorecard-heading">
            <SectionTitle
              step={1}
              title="Scorecard"
              required
              description="The checklist every call is scored on: sections, checks, points and critical items. Upload it as an Excel sheet, CSV or PDF."
            />
          </div>

          <div className="bg-card grid gap-5 rounded-xl border p-5">
            {current ? (
              <div className="grid gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="grid min-w-0 gap-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <ClipboardList
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden
                      />
                      <span className="truncate">{current.name}</span>
                      <Badge
                        variant="secondary"
                        className="bg-pass-soft text-pass"
                      >
                        Used for scoring
                      </Badge>
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {checks.length} checks
                      {checks.some((c) => c.critical)
                        ? ` · ${checks.filter((c) => c.critical).length} critical`
                        : ""}{" "}
                      · pass at {Number(version?.pass_threshold ?? 80)}% ·
                      version {version?.version ?? 1}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/app/${org.slug}/documents/scorecards/${current.id}`}
                    >
                      <Pencil aria-hidden="true" />
                      {canEditScorecard ? "Review and edit" : "View checks"}
                    </Link>
                  </Button>
                </div>
                {definition && (
                  <details className="text-sm">
                    <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                      Show the {checks.length} checks the AI scores
                    </summary>
                    <div className="mt-2 grid gap-3">
                      {definition.sections.map((s, i) => (
                        <div key={i} className="grid gap-1">
                          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                            {s.title}
                          </p>
                          <ul className="divide-y rounded-lg border">
                            {s.criteria.map((c) => (
                              <li
                                key={c.key}
                                className="flex items-center gap-3 px-3 py-2"
                              >
                                <span className="flex-1">{c.label}</span>
                                {c.critical && (
                                  <Badge
                                    variant="secondary"
                                    className="bg-alert-soft text-alert"
                                  >
                                    Critical
                                  </Badge>
                                )}
                                <span className="text-muted-foreground w-14 text-right text-xs tabular-nums">
                                  {c.points} pt{c.points === 1 ? "" : "s"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <p className="bg-review-soft text-review rounded-lg px-3 py-2 text-sm">
                No scorecard yet. Calls can&apos;t be scored until you upload
                one.
              </p>
            )}

            {canEditScorecard ? (
              <div className={current ? "border-t pt-5" : undefined}>
                <UploadScorecardForm orgId={org.id} replacing={!!current} />
              </div>
            ) : (
              !current && (
                <p className="text-muted-foreground text-sm">
                  Ask an admin or QA analyst to upload the scorecard.
                </p>
              )
            )}
          </div>

          {others.length > 0 && (
            <details className="text-sm">
              <summary className="text-muted-foreground hover:text-foreground cursor-pointer">
                Earlier scorecards ({others.length})
              </summary>
              <ul className="bg-card mt-2 divide-y rounded-xl border">
                {others.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center gap-3 px-4 py-3"
                  >
                    <Link
                      href={`/app/${org.slug}/documents/scorecards/${c.id}`}
                      className="min-w-0 flex-1 truncate hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.archived && <Badge variant="secondary">Archived</Badge>}
                    {canEditScorecard && (
                      <ScorecardRowActions
                        orgId={org.id}
                        id={c.id}
                        isDefault={false}
                        archived={c.archived}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {/* 2. Reference documents */}
        <section className="grid gap-4" aria-labelledby="references-heading">
          <div id="references-heading">
            <SectionTitle
              step={2}
              title="Reference documents"
              description="Policies, call scripts, product sheets, price lists and QA guides as PDF, Word, Excel or CSV. The AI checks what agents say against them."
            />
          </div>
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
            <ul className="bg-card divide-y rounded-xl border">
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
