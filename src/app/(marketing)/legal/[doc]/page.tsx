import type { Metadata } from "next";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { MarketingPageShell, ProseHeader } from "@/components/marketing/page-shell";
import {
  LEGAL_DOCS,
  LEGAL_ENTITY,
  LEGAL_STATUS,
  PLACEHOLDER_LABEL,
  type DocKey,
} from "@/content/legal";

export const dynamicParams = false;
export function generateStaticParams() {
  return (Object.keys(LEGAL_DOCS) as DocKey[]).map((doc) => ({ doc }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doc: string }>;
}): Promise<Metadata> {
  const { doc } = await params;
  const d = LEGAL_DOCS[doc as DocKey];
  if (!d) return {};
  return {
    title: d.title,
    alternates: { canonical: `/legal/${doc}` },
    // Drafts stay out of search results until counsel signs them off.
    robots: LEGAL_STATUS === "final" ? undefined : { index: false, follow: true },
  };
}

/** Replaces {{field}} with the company detail, or a highlighted blank if it is not filled in yet. */
function fill(text: string) {
  return text.split(/(\{\{\w+\}\})/g).map((part, i) => {
    const m = part.match(/^\{\{(\w+)\}\}$/);
    if (!m) return <Fragment key={i}>{part}</Fragment>;
    const key = m[1] as keyof typeof LEGAL_ENTITY;
    const value = LEGAL_ENTITY[key];
    if (value) return <Fragment key={i}>{value}</Fragment>;
    return (
      <mark
        key={i}
        className="bg-review-soft text-review rounded px-1 font-medium whitespace-nowrap"
      >
        [{PLACEHOLDER_LABEL[key] ?? key}]
      </mark>
    );
  });
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = LEGAL_DOCS[doc as DocKey];
  if (!d) notFound();
  const effective = LEGAL_ENTITY.effectiveDate;

  return (
    <MarketingPageShell locale="en" page={doc as DocKey}>
      <ProseHeader eyebrow="Legal" title={d.title} />
      <article className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
        {LEGAL_STATUS === "draft" && (
          <div
            className="border-review/60 bg-review-soft text-review mb-10 rounded-xl border-2 border-dashed p-5 text-sm"
            role="note"
          >
            <strong className="font-semibold">Draft for legal review.</strong> This
            document is not yet final and may change before general availability.
            Highlighted items are still to be completed.
          </div>
        )}

        <p className="text-muted-foreground text-lg leading-relaxed text-pretty">
          {fill(d.summary)}
        </p>
        <p className="text-muted-foreground mt-4 text-sm">
          Effective date: {effective || fill("{{effectiveDate}}")}
        </p>

        <div className="mt-10 grid gap-10">
          {d.blocks.map((b) => (
            <section key={b.h} className="border-t pt-8">
              <h2 className="text-xl font-medium">{b.h}</h2>
              {b.p?.map((p) => (
                <p
                  key={p.slice(0, 40)}
                  className="text-muted-foreground mt-3 leading-relaxed text-pretty"
                >
                  {fill(p)}
                </p>
              ))}
              {b.list && (
                <ul className="text-muted-foreground mt-3 grid list-disc gap-2 pl-5 leading-relaxed">
                  {b.list.map((li) => (
                    <li key={li.slice(0, 40)} className="text-pretty">
                      {fill(li)}
                    </li>
                  ))}
                </ul>
              )}
              {b.table && (
                <div className="mt-4 overflow-x-auto rounded-xl border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/60">
                      <tr>
                        {b.table[0]!.map((th) => (
                          <th key={th} scope="col" className="px-4 py-2.5 font-medium">
                            {th}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {b.table.slice(1).map((row) => (
                        <tr key={row[0]} className="border-t align-top">
                          {row.map((cell, i) => (
                            <td
                              key={i}
                              className={
                                i === 0
                                  ? "px-4 py-2.5 font-medium"
                                  : "text-muted-foreground px-4 py-2.5"
                              }
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      </article>
    </MarketingPageShell>
  );
}
