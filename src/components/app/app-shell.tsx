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
import { CURRENT_PHASE, NAV_SECTIONS } from "./nav";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";
import { CommandPalette } from "./command-palette";

export type ShellOrg = { id: string; slug: string; name: string; role: OrgRole };
export type ShellUser = { name: string | null; email: string; avatarUrl: string | null; isSuperAdmin: boolean };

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
      router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
    }
  }, [searchParams, pathname, router]);

  // Global shortcuts: ⌘K / Ctrl+K palette, "g" then a letter to navigate.
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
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
        const item = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.shortcut === `G ${e.key.toUpperCase()}`);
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

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col gap-4 p-3">
      <div className="px-2 pt-1">
        <Link href={`/app/${current.slug}`} className="rounded-md" aria-label="Coops dashboard">
          <Logo />
        </Link>
      </div>
      <OrgSwitcher current={current} orgs={orgs} />
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="border-sidebar-border bg-background text-muted-foreground hover:text-foreground flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm"
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="flex-1 text-left">Search or jump to…</span>
        <kbd className="bg-muted rounded px-1.5 font-mono text-[11px]">⌘K</kbd>
      </button>
      <div className="flex-1 space-y-5 overflow-y-auto">
        {NAV_SECTIONS.map((section, si) => (
          <div key={si} className="space-y-0.5">
            {section.title && (
              <p className="text-muted-foreground px-2 pb-1 text-[11px] font-medium tracking-wider uppercase">{section.title}</p>
            )}
            {section.items
              .filter((item) => !item.permission || can(current.role, item.permission))
              .map((item) => {
                const href = item.href(current.slug);
                const active = href === `/app/${current.slug}` ? pathname === href : pathname.startsWith(href);
                const soon = (item.phase ?? 0) > CURRENT_PHASE;
                return (
                  <Link
                    key={item.label}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                      active ? "bg-sidebar-accent text-foreground font-medium" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4" aria-hidden="true" />
                    <span className="flex-1">{item.label}</span>
                    {soon && (
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal">
                        Soon
                      </Badge>
                    )}
                  </Link>
                );
              })}
          </div>
        ))}
      </div>
      <UserMenu user={user} orgSlug={current.slug} />
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#main" className="bg-foreground text-background sr-only z-50 rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <aside className="bg-sidebar border-sidebar-border sticky top-0 hidden h-dvh border-r lg:block">{sidebar}</aside>

      <header className="bg-background/80 sticky top-0 z-30 flex items-center gap-2 border-b px-4 py-2 backdrop-blur lg:hidden">
        <Button variant="ghost" size="icon" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
          <Menu />
        </Button>
        <Logo />
        <Button variant="ghost" size="icon" className="ml-auto" onClick={() => setPaletteOpen(true)} aria-label="Search">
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
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} current={current} orgs={orgs} />
    </div>
  );
}
