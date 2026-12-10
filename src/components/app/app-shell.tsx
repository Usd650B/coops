"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, Search } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { can } from "@/lib/orgs/roles";
import { cn } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";
import {
  ALL_NAV_ITEMS,
  CURRENT_PHASE,
  FOOTER_NAV,
  NAV_SECTIONS,
  type NavItem,
} from "./nav";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";
import { CommandPalette } from "./command-palette";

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
  children,
}: {
  current: ShellOrg;
  orgs: ShellOrg[];
  user: ShellUser;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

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

  // Global shortcuts: ⌘K / Ctrl+K palette, "g" then a letter to navigate.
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
      if (e.key === "g") {
        pendingG = Date.now();
        return;
      }
      if (Date.now() - pendingG < 1000) {
        const item = ALL_NAV_ITEMS.find(
          (i) => i.shortcut === `G ${e.key.toUpperCase()}`,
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
  }, [router, current.slug]);

  const visible = (items: NavItem[]) =>
    items.filter(
      (item) => !item.permission || can(current.role, item.permission),
    );

  const navLink = (item: NavItem) => {
    const href = item.href(current.slug);
    const active =
      href === `/app/${current.slug}`
        ? pathname === href
        : pathname.startsWith(href);
    const soon = (item.phase ?? 0) > CURRENT_PHASE;
    return (
      <Link
        key={item.label}
        href={href}
        onClick={() => setMobileOpen(false)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors",
          active
            ? "bg-background text-foreground font-medium shadow-[0_1px_2px_rgb(0_0_0/0.06),0_0_0_1px_var(--sidebar-border)]"
            : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="bg-brand absolute top-2 bottom-2 -left-3 w-1 rounded-r-full"
          />
        )}
        <item.icon
          className={cn(
            "size-[18px] shrink-0",
            active
              ? "text-brand-ink"
              : "text-muted-foreground group-hover:text-foreground",
          )}
          strokeWidth={active ? 2.25 : 1.75}
          aria-hidden="true"
        />
        <span className="flex-1 truncate">{item.label}</span>
        {soon && (
          <Badge
            variant="outline"
            className="px-1.5 py-0 text-[10px] font-normal"
          >
            Soon
          </Badge>
        )}
      </Link>
    );
  };

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="grid gap-4 px-3 pt-5 pb-4">
        <Link
          href={`/app/${current.slug}`}
          className="w-fit rounded-md px-2.5"
          aria-label="Coops dashboard"
        >
          <Logo />
        </Link>
        <OrgSwitcher current={current} orgs={orgs} />
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="text-muted-foreground hover:text-foreground hover:bg-sidebar-accent flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors"
        >
          <Search className="size-4" aria-hidden="true" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="border-sidebar-border bg-background text-muted-foreground rounded border px-1.5 py-px font-mono text-[10px]">
            ⌘K
          </kbd>
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {NAV_SECTIONS.map((section, si) => {
          const items = visible(section.items);
          if (!items.length) return null;
          return (
            <div key={si} className="grid gap-1">
              {section.title && (
                <p className="text-muted-foreground/80 px-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] uppercase">
                  {section.title}
                </p>
              )}
              {items.map(navLink)}
            </div>
          );
        })}
      </div>

      <div className="border-sidebar-border grid gap-1 border-t px-3 pt-3 pb-4">
        {visible(FOOTER_NAV).map(navLink)}
        <UserMenu user={user} orgSlug={current.slug} />
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a
        href="#main"
        className="bg-foreground text-background sr-only z-50 rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh border-r lg:block">
        {sidebar}
      </aside>

      <header className="bg-background/80 sticky top-0 z-30 flex items-center gap-2 border-b px-4 py-2 backdrop-blur lg:hidden">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
        >
          <Menu />
        </Button>
        <Logo />
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          onClick={() => setPaletteOpen(true)}
          aria-label="Search"
        >
          <Search />
        </Button>
      </header>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="bg-sidebar w-[280px] p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>

      <main id="main" className="min-w-0">
        {children}
      </main>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        current={current}
        orgs={orgs}
      />
    </div>
  );
}
