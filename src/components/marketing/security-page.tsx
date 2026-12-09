import type { Metadata } from "next";
import { securityCopy } from "@/i18n/security";
import type { Locale } from "@/lib/marketing/data";
import { MarketingPageShell, ProseHeader } from "./page-shell";

export function securityMetadata(locale: Locale): Metadata {
  const c = securityCopy[locale];
  return {
    title: c.meta.title,
    description: c.meta.description,
    alternates: { canonical: locale === "sw" ? "/sw/security" : "/security", languages: { en: "/security", sw: "/sw/security" } },
    openGraph: { title: c.meta.title, description: c.meta.description, url: locale === "sw" ? "/sw/security" : "/security" },
  };
}

export function SecurityPage({ locale }: { locale: Locale }) {
  const c = securityCopy[locale];
  return (
    <MarketingPageShell locale={locale} page="securityPage" alternatePath={{ en: "/security", sw: "/sw/security" }}>
      <ProseHeader eyebrow={c.eyebrow} title={c.title} lead={c.lead} />
      <div className="mx-auto grid max-w-3xl gap-10 px-5 pb-24 sm:px-8">
        {c.blocks.map((b) => (
          <section key={b.title} className="border-t pt-8">
            <h2 className="text-xl font-medium">{b.title}</h2>
            {b.body.map((p) => (
              <p key={p.slice(0, 32)} className="text-muted-foreground mt-3 leading-relaxed text-pretty">
                {p}
              </p>
            ))}
          </section>
        ))}
        <p className="border-t pt-8 text-sm">{c.contact}</p>
      </div>
    </MarketingPageShell>
  );
}
