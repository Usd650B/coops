"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { toast } from "sonner";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { can } from "@/lib/orgs/roles";
import { cn } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";
import type { PeriodKey } from "@/lib/analytics/period";
import { activeItem, ALL_NAV_ITEMS, NAV_SECTIONS, type NavItem } from "./nav";
import { CommandPalette } from "./command-palette";
import { OrgSwitcher } from "./org-switcher";
import { TopBar } from "./top-bar";
import { UserMenu } from "./user-menu";
import { SIDEBAR_COOKIE } from "./shell-prefs";

export type ShellOrg = {
  id: string;
  slug: string;
  name: string;
  role: OrgRole;
};
export type ShellUser = {
  name: string | null;
  email: string;
  avatarUrl: string | null;
  isSuperAdmin: boolean;
};

const TOASTS: Record<string, string> = {
  "password-updated": "Password updated.",
};

export function AppShell({
  current,
  orgs,
  user,
  collapsed: initiallyCollapsed,
  savedPeriod,
  openAlerts,
  children,
}: {
  current: ShellOrg;
  orgs: ShellOrg[];
  user: ShellUser;
  collapsed: boolean;
  savedPeriod: PeriodKey;
  openAlerts: number;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  };
  const toggleRef = useRef(toggleCollapsed);
  useEffect(() => {
    toggleRef.current = toggleCollapsed;
  });

  // One-shot toasts passed via ?toast=key after redirects.
  useEffect(() => {
    const key = searchParams.get("toast");
    if (key && TOASTS[key]) {
      toast.success(TOASTS[key]);
      const params = new URLSearchParams(searchParams);
      params.delete("toast");
      router.replace(params.size ? `${pathname}?${params}` : pathname, {
        scroll: false,
      });
    }
  }, [searchParams, pathname, router]);

  // Global shortcuts: ⌘K / Ctrl+K palette, "g" then a letter to navigate, "[" to fold the sidebar.
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "[") {
        e.preventDefault();
        toggleRef.current();
        return;
      }
      if (e.key === "g") {
        pendingG = Date.now();
        return;
      }
      if (Date.now() - pendingG < 1000) {
        const item = ALL_NAV_ITEMS.find(
          (i) =>
            i.shortcut === `G ${e.key.toUpperCase()}` &&
            (!i.permission || can(current.role, i.permission)),
        );
        if (item) {
          e.preventDefault();
          router.push(item.href(current.slug));
        }
        pendingG = 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, current.slug, current.role]);

  const active = activeItem(pathname, current.slug);
  const visible = (items: NavItem[]) =>
    items.filter(
      (item) => !item.permission || can(current.role, item.permission),
    );

  const sidebar = (folded: boolean) => (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-14 shrink-0 items-center gap-2 pr-2 pl-4",
          folded && "flex-col justify-center gap-1 px-0 pt-3 h-auto",
        )}
      >
        <Link
          href={`/app/${current.slug}`}
          className="rounded-md"
          aria-label="Coops dashboard"
        >
          {folded ? <LogoMark className="size-7" /> : <Logo />}
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={folded ? "Expand sidebar" : "Collapse sidebar"}
          title={folded ? "Expand sidebar  [" : "Collapse sidebar  ["}
          className={cn(
            "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground hidden size-8 place-items-center rounded-md transition-colors lg:grid",
            !folded && "ml-auto",
          )}
        >
          {folded ? (
            <PanelLeftOpen className="size-[17px]" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="size-[17px]" aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        className={cn(
          "flex-1 space-y-4 overflow-y-auto pt-1 pb-4",
          folded ? "px-2" : "px-3",
        )}
      >
        {NAV_SECTIONS.map((section) => {
          const items = visible(section.items);
          if (!items.length) return null;
          return (
            <div key={section.title} className="grid gap-0.5">
              {folded ? (
                <div
                  aria-hidden="true"
                  className="bg-sidebar-border mx-2 mb-1 h-px first:hidden"
                />
              ) : (
                <p className="text-muted-foreground px-2.5 pt-1 pb-1.5 text-xs font-medium">
                  {section.title}
                </p>
              )}
              {items.map((item) => (
                <NavLink
                  key={item.label}
                  item={item}
                  slug={current.slug}
                  active={item === active}
                  folded={folded}
                  onNavigate={() => setMobileOpen(false)}
                />
              ))}
            </div>
          );
        })}
      </div>

      <div
        className={cn(
          "border-sidebar-border shrink-0 border-t p-2",
          folded
            ? "flex flex-col items-center gap-1"
            : "flex items-center gap-1",
        )}
      >
        <OrgSwitcher current={current} orgs={orgs} folded={folded} />
        <UserMenu user={user} orgSlug={current.slug} folded={folded} />
      </div>
    </nav>
  );

  return (
    <TooltipProvider delayDuration={150}>
      <div
        className={cn(
          "min-h-dvh lg:grid print:block!",
          collapsed ? "lg:grid-cols-[64px_1fr]" : "lg:grid-cols-[260px_1fr]",
        )}
      >
        <a
          href="#main"
          className="bg-foreground text-background sr-only z-50 rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <aside className="bg-sidebar text-sidebar-foreground border-sidebar-border sticky top-0 hidden h-dvh border-r lg:block print:hidden!">
          {sidebar(collapsed)}
        </aside>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            className="bg-sidebar text-sidebar-foreground w-[272px] border-none p-0"
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            {sidebar(false)}
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-col">
          <TopBar
            current={current}
            savedPeriod={savedPeriod}
            openAlerts={openAlerts}
            onOpenMenu={() => setMobileOpen(true)}
            onSearch={() => setPaletteOpen(true)}
          />
          <main id="main" className="min-w-0 flex-1">
            {/* Pages sit in a centred column, so wide screens don't leave them hugging the left. */}
            <div className="mx-auto w-full max-w-[86rem] print:max-w-none">
              {children}
            </div>
          </main>
        </div>
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          current={current}
          orgs={orgs}
        />
      </div>
    </TooltipProvider>
  );
}

function NavLink({
  item,
  slug,
  active,
  folded,
  onNavigate,
}: {
  item: NavItem;
  slug: string;
  active: boolean;
  folded: boolean;
  onNavigate: () => void;
}) {
  const link = (
    <Link
      href={item.href(slug)}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={folded ? item.label : undefined}
      className={cn(
        "text-sidebar-foreground flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
        folded && "mx-auto size-10 justify-center px-0",
        active ? "bg-sidebar-accent" : "hover:bg-sidebar-accent",
      )}
    >
      <item.icon
        className="size-[18px] shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      {!folded && <span className="flex-1 truncate">{item.label}</span>}
    </Link>
  );
  if (!folded) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}
