import { marketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { WorkspaceShell, type Subpage } from "./workspace-shell";
import { SiteFooter } from "./sections";
import { Eyebrow } from "./primitives";

/** Workspace frame + footer around marketing sub-pages (security, contact sales, legal). */
export function MarketingPageShell({
  locale,
  page,
  alternatePath,
  children,
}: {
  locale: Locale;
  page: Subpage;
  alternatePath?: { en: string; sw: string };
  children: React.ReactNode;
}) {
  const dict = marketingDict[locale];
  return (
    <div lang={locale}>
      <a href="#main" className="bg-foreground text-background sr-only z-[60] rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        {dict.common.skip}
      </a>
      <WorkspaceShell dict={dict} locale={locale} subpage={page} alternatePath={alternatePath}>
        <main id="main">{children}</main>
        <SiteFooter dict={dict.footer} locale={locale} alternatePath={alternatePath ?? { en: "/", sw: "/sw" }} />
      </WorkspaceShell>
    </div>
  );
}

export function ProseHeader({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <header className="mx-auto max-w-3xl px-5 pt-16 pb-10 sm:px-8 sm:pt-24">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="font-serif text-[length:var(--text-h1)] leading-[1.05] text-balance">{title}</h1>
      {lead && <p className="text-muted-foreground mt-5 text-[length:var(--text-lead)] text-pretty">{lead}</p>}
    </header>
  );
}
