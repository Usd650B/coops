"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  CalendarDays,
  ChevronRight,
  ChevronsLeft,
  CircleAlert,
  CircleHelp,
  CirclePlay,
  FileLock2,
  FileText,
  Globe2,
  House,
  LayoutGrid,
  LogIn,
  MapPin,
  Menu,
  MonitorSmartphone,
  PanelLeftOpen,
  Rocket,
  ShieldCheck,
  Tag,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { localePath, type MarketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { cn } from "@/lib/utils";

type PageKey = keyof MarketingDict["workspace"]["pages"];

/** Landing sections, in page order, as they appear in the sidebar. `id` is the section's DOM id. */
const GROUPS: { group: keyof MarketingDict["workspace"]["groups"]; pages: { key: PageKey; id: string; icon: LucideIcon }[] }[] = [
  {
    group: "product",
    pages: [
      { key: "overview", id: "overview", icon: House },
      { key: "reel", id: "see-it-work", icon: CirclePlay },
      { key: "problem", id: "problem", icon: CircleAlert },
      { key: "how", id: "how", icon: Workflow },
      { key: "product", id: "product", icon: LayoutGrid },
      { key: "eastAfrica", id: "east-africa", icon: MapPin },
      { key: "screens", id: "screens", icon: MonitorSmartphone },
    ],
  },
  {
    group: "evaluate",
    pages: [
      { key: "industries", id: "industries", icon: Building2 },
      { key: "security", id: "security", icon: ShieldCheck },
      { key: "pricing", id: "pricing", icon: Tag },
      { key: "faq", id: "faq", icon: CircleHelp },
      { key: "start", id: "get-started", icon: Rocket },
    ],
  },
];
const ALL_PAGES = GROUPS.flatMap((g) => g.pages);

/** Stand-alone marketing pages that live in the same frame. */
export type Subpage = "demo" | "securityPage" | "terms" | "privacy" | "dpa";
const SUBPAGE_ICON: Record<Subpage, LucideIcon> = {
  demo: CalendarDays,
  securityPage: FileLock2,
  terms: FileText,
  privacy: FileText,
  dpa: FileText,
};

/**
 * Workspace-style frame for the landing page: a sidebar listing the page's sections like
 * documents (with scroll-spy), a slim top bar with a breadcrumb, and a wide content column.
 * Below `lg` the sidebar becomes a modal drawer. On a sub-page (`subpage` set) the section
 * links point back to the landing page and the breadcrumb names the sub-page instead.
 */
export function WorkspaceShell({
  dict,
  locale,
  subpage,
  alternatePath,
  children,
}: {
  dict: MarketingDict;
  locale: Locale;
  subpage?: Subpage;
  /** Language-switch targets for this page. */
  alternatePath?: { en: string; sw: string };
  children: React.ReactNode;
}) {
  const ws = dict.workspace;
  const home = localePath(locale);
  const onLanding = !subpage;
  const [active, setActive] = useState<string | null>(onLanding ? "overview" : null);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  // Scroll-spy: the section crossing the upper third of the viewport is "current".
  useEffect(() => {
    if (!onLanding) return;
    const els = ALL_PAGES.map((p) => document.getElementById(p.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-30% 0px -65% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [onLanding]);

  const closeDrawer = useCallback(() => {
    setDrawer(false);
    openerRef.current?.focus();
  }, []);

  // Drawer: Escape closes, focus moves in, background scroll locks, Tab stays inside.
  useEffect(() => {
    if (!drawer) return;
    const panel = drawerRef.current;
    panel?.querySelector<HTMLElement>("a, button")?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeDrawer();
      if (e.key !== "Tab" || !panel) return;
      const f = [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawer, closeDrawer]);

  // Close the drawer if the viewport grows into the desktop layout.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => mq.matches && setDrawer(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const section = ALL_PAGES.find((p) => p.id === active) ?? ALL_PAGES[0]!;
  const subLabel: Record<Subpage, string> = {
    demo: ws.links.demo,
    securityPage: ws.links.securityPage,
    terms: dict.footer.links.terms,
    privacy: dict.footer.links.privacy,
    dpa: dict.footer.links.dpa,
  };
  const subHref: Record<Subpage, string> = {
    demo: "/demo",
    securityPage: localePath(locale, "/security"),
    terms: "/legal/terms",
    privacy: "/legal/privacy",
    dpa: "/legal/dpa",
  };
  const crumb = subpage
    ? { href: subHref[subpage], label: subLabel[subpage], Icon: SUBPAGE_ICON[subpage], current: "page" as const }
    : { href: `#${section.id}`, label: ws.pages[section.key], Icon: section.icon, current: "location" as const };
  const sectionHref = (id: string) => (onLanding ? `#${id}` : `${home}#${id}`);
  const routeLink = (key: Subpage, inDrawer: boolean, icon?: LucideIcon) => (
    <SideLink
      key={key}
      href={subHref[key]}
      icon={icon ?? SUBPAGE_ICON[key]}
      label={subLabel[key]}
      current={subpage === key}
      currentKind="page"
      onNavigate={inDrawer ? closeDrawer : undefined}
    />
  );
  const languages = alternatePath ?? { en: localePath("en"), sw: localePath("sw") };

  const sidebar = (inDrawer: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 px-3">
        <Link href={home} className="hover:bg-sidebar-accent flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1" aria-label="Coops home">
          <Logo className="h-6" />
        </Link>
        <button
          type="button"
          onClick={inDrawer ? closeDrawer : () => setCollapsed(true)}
          aria-label={inDrawer ? ws.closeSidebar : ws.collapse}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground ml-auto grid size-8 place-items-center rounded-md"
        >
          {inDrawer ? <X className="size-4" /> : <ChevronsLeft className="size-4" />}
        </button>
      </div>

      <nav aria-label={ws.sidebar} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <ul className="grid gap-px">
          {routeLink("demo", inDrawer)}
          <SideLink href="/login" icon={LogIn} label={ws.links.login} onNavigate={inDrawer ? closeDrawer : undefined} />
        </ul>

        {GROUPS.map((g) => (
          <div key={g.group} className="mt-5">
            <p className="text-muted-foreground px-2 pb-1 text-xs font-medium">{ws.groups[g.group]}</p>
            <ul className="grid gap-px">
              {g.pages.map((p) => (
                <SideLink
                  key={p.id}
                  href={sectionHref(p.id)}
                  icon={p.icon}
                  label={ws.pages[p.key]}
                  current={active === p.id}
                  onNavigate={inDrawer ? (onLanding ? () => setDrawer(false) : closeDrawer) : undefined}
                />
              ))}
            </ul>
          </div>
        ))}

        <div className="mt-5">
          <p className="text-muted-foreground px-2 pb-1 text-xs font-medium">{ws.groups.more}</p>
          <ul className="grid gap-px">
            {(["securityPage", "terms", "privacy", "dpa"] as const).map((k) => routeLink(k, inDrawer))}
          </ul>
        </div>
      </nav>

      <div className="shrink-0 space-y-3 border-t p-3">
        <nav aria-label={dict.footer.language} className="flex items-center gap-1 text-sm">
          <Globe2 className="text-muted-foreground mr-1 size-4" aria-hidden="true" />
          {(["en", "sw"] as const).map((l) => (
            <Link
              key={l}
              href={languages[l]}
              hrefLang={l}
              lang={l}
              aria-current={locale === l ? "true" : undefined}
              className="text-muted-foreground hover:text-foreground aria-[current]:bg-sidebar-accent aria-[current]:text-foreground rounded px-2 py-1"
            >
              {l === "en" ? "English" : "Kiswahili"}
            </Link>
          ))}
        </nav>
        <Button asChild className="w-full">
          <Link href="/signup">{ws.startFree}</Link>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="mkt bg-background text-foreground min-h-dvh">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "bg-sidebar text-sidebar-foreground border-sidebar-border fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r transition-transform duration-200 lg:block",
          collapsed && "-translate-x-full",
        )}
        aria-hidden={collapsed || undefined}
        inert={collapsed || undefined}
      >
        {sidebar(false)}
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={closeDrawer} aria-hidden="true" />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={ws.sidebar}
            className="bg-sidebar text-sidebar-foreground absolute inset-y-0 left-0 w-[min(300px,85vw)] shadow-xl"
          >
            {sidebar(true)}
          </div>
        </div>
      )}

      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-0" : "lg:pl-[248px]")}>
        {/* Top bar */}
        <header className="bg-background/85 sticky top-0 z-30 border-b backdrop-blur-md">
          <div className="flex h-12 items-center gap-2 px-3 sm:px-4">
            <button
              ref={openerRef}
              type="button"
              onClick={() => setDrawer(true)}
              aria-label={ws.openSidebar}
              aria-expanded={drawer}
              className="hover:bg-muted grid size-9 place-items-center rounded-md lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            {collapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                aria-label={ws.expand}
                className="hover:bg-muted hidden size-9 place-items-center rounded-md lg:grid"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            )}
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex items-center gap-1 text-sm">
                <li className="flex items-center">
                  <Link href={home} className="hover:bg-muted flex items-center gap-1.5 rounded-md px-1.5 py-1.5 font-medium">
                    <Logo className="h-5" />
                  </Link>
                </li>
                <li aria-hidden="true" className="text-muted-foreground/60">
                  <ChevronRight className="size-3.5" />
                </li>
                <li className="min-w-0">
                  <Link
                    href={crumb.href}
                    aria-current={crumb.current}
                    className="hover:bg-muted flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1"
                  >
                    <crumb.Icon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{crumb.label}</span>
                  </Link>
                </li>
              </ol>
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <Button asChild variant="ghost" size="sm" className="hidden md:inline-flex">
                <Link href="/demo">{ws.links.demo}</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">{ws.links.login}</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/signup">{ws.startFree}</Link>
              </Button>
            </div>
          </div>
        </header>

        {children}
      </div>
    </div>
  );
}

function SideLink({
  href,
  icon: Icon,
  label,
  current,
  currentKind = "location",
  onNavigate,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  current?: boolean;
  currentKind?: "location" | "page";
  onNavigate?: () => void;
}) {
  const cls = cn(
    "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
    current
      ? "bg-sidebar-accent text-foreground font-medium"
      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-foreground",
  );
  const inner = (
    <>
      <Icon className={cn("size-4 shrink-0", current ? "text-brand-ink" : "text-muted-foreground")} aria-hidden="true" />
      <span className="truncate">{label}</span>
      {current && <span className="bg-brand ml-auto size-1.5 shrink-0 rounded-full ring-1 ring-black/15" aria-hidden="true" />}
    </>
  );
  return (
    <li>
      {href.startsWith("#") ? (
        <a href={href} className={cls} aria-current={current ? currentKind : undefined} onClick={onNavigate}>
          {inner}
        </a>
      ) : (
        <Link href={href} className={cls} aria-current={current ? currentKind : undefined} onClick={onNavigate}>
          {inner}
        </Link>
      )}
    </li>
  );
}
