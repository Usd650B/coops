import { marketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { SiteHeader, type NavPage } from "./site-header";
import { SiteFooter } from "./sections";
import { Eyebrow } from "./primitives";

/** Top bar + footer around marketing sub-pages (security, contact sales, legal). */
export function MarketingPageShell({
  locale,
  page,
  alternatePath,
  children,
}: {
  locale: Locale;
  page: NavPage;
  alternatePath?: { en: string; sw: string };
  children: React.ReactNode;
}) {
  const dict = marketingDict[locale];
  return (
    <div lang={locale}>
      <a href="#main" className="bg-foreground text-background sr-only z-[60] rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        {dict.common.skip}
      </a>
      <SiteHeader dict={dict.nav} locale={locale} current={page} />
      <main id="main">{children}</main>
      <SiteFooter dict={dict.footer} locale={locale} alternatePath={alternatePath ?? { en: "/", sw: "/sw" }} />
    </div>
  );
}

export function ProseHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <header className="mx-auto max-w-3xl px-5 pt-16 pb-10 sm:px-8 sm:pt-24">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="font-serif text-[length:var(--text-h1)] leading-[1.03] font-normal tracking-[-0.04em] text-balance">{title}</h1>
      {lead && <p className="text-muted-foreground mt-5 text-[length:var(--text-lead)] text-pretty">{lead}</p>}
    </header>
  );
}
