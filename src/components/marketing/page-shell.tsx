import { marketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { SiteNav } from "./site-nav";
import { SiteFooter } from "./sections";

/** Nav + footer around marketing sub-pages (security, demo, legal). */
export function MarketingPageShell({
  locale,
  alternatePath,
  children,
}: {
  locale: Locale;
  alternatePath?: { en: string; sw: string };
  children: React.ReactNode;
}) {
  const dict = marketingDict[locale];
  return (
    <div lang={locale}>
      <a href="#main" className="bg-foreground text-background sr-only z-[60] rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        {dict.common.skip}
      </a>
      <SiteNav dict={dict} locale={locale} />
      <main id="main">{children}</main>
      <SiteFooter dict={dict.footer} locale={locale} alternatePath={alternatePath ?? { en: "/", sw: "/sw" }} />
    </div>
  );
}

export function ProseHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <header className="mx-auto max-w-3xl px-5 pt-16 pb-10 sm:px-8 sm:pt-24">
      <p className="text-muted-foreground mb-4 font-mono text-xs tracking-[0.18em] uppercase">{eyebrow}</p>
      <h1 className="font-serif text-[length:var(--text-h1)] leading-[1.05] text-balance">{title}</h1>
      {lead && <p className="text-muted-foreground mt-5 text-[length:var(--text-lead)] text-pretty">{lead}</p>}
    </header>
  );
}
