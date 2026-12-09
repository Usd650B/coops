import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPageShell, ProseHeader } from "@/components/marketing/page-shell";

const DOCS = {
  terms: "Terms of service",
  privacy: "Privacy policy",
  dpa: "Data processing agreement",
} as const;
type Doc = keyof typeof DOCS;

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(DOCS).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const { doc } = await params;
  const title = DOCS[doc as Doc];
  // Placeholders must not be indexed until counsel provides the real documents.
  return title ? { title, robots: { index: false, follow: true } } : {};
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const title = DOCS[doc as Doc];
  if (!title) notFound();
  return (
    <MarketingPageShell locale="en" page={doc as Doc}>
      <ProseHeader eyebrow="Legal" title={title} />
      <div className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
        <div className="border-review/60 bg-review-soft text-review rounded-xl border-2 border-dashed p-6 text-sm" role="note">
          This document is being prepared with legal counsel and will be published here before general availability. If you need it now, please request it
          through the demo form.
        </div>
      </div>
    </MarketingPageShell>
  );
}
