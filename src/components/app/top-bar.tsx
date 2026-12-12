"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Bell,
  BookOpen,
  CalendarRange,
  ChevronDown,
  CircleHelp,
  Keyboard,
  Menu,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogoMark } from "@/components/brand/logo";
import { listOpenAlerts, type AlertPreview } from "@/app/(app)/alerts-actions";
import {
  isPeriodKey,
  PERIOD_COOKIE,
  PERIODS,
  type PeriodKey,
} from "@/lib/analytics/period";
import { can } from "@/lib/orgs/roles";
import { cn, timeAgo } from "@/lib/utils";
import { activeItem, ALL_NAV_ITEMS, breadcrumbFor, type Crumb } from "./nav";
import { OrgSwitcher } from "./org-switcher";
import { UserMenu } from "./user-menu";
import type { ShellOrg, ShellUser } from "./app-shell";

export function TopBar({
  current,
  orgs,
  user,
  savedPeriod,
  openAlerts,
  onOpenMenu,
  onSearch,
}: {
  current: ShellOrg;
  orgs: ShellOrg[];
  user: ShellUser;
  savedPeriod: PeriodKey;
  openAlerts: number;
  onOpenMenu: () => void;
  onSearch: () => void;
}) {
  const pathname = usePathname();
  const crumbs = breadcrumbFor(pathname, current.slug);
  const showPeriod = activeItem(pathname, current.slug)?.usesPeriod ?? false;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  return (
    <header className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 backdrop-blur sm:px-4 lg:px-6 print:hidden">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMenu}
        aria-label="Open navigation"
      >
        <Menu />
      </Button>
      <Link
        href={`/app/${current.slug}`}
        className="lg:hidden"
        aria-label="Coops dashboard"
      >
        <LogoMark className="size-7" />
      </Link>
      <Breadcrumb crumbs={crumbs} />

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onSearch}
          className="border-input bg-card text-muted-foreground hover:text-foreground hover:border-foreground/25 hidden h-9 w-56 items-center gap-2 rounded-md border px-2.5 text-sm transition-colors md:flex xl:w-72"
        >
          <Search className="size-4" aria-hidden="true" />
          <span className="flex-1 truncate text-left">
            Search calls, agents, pages
          </span>
          <kbd className="bg-muted rounded px-1.5 py-px font-mono text-[10px]">
            ⌘K
          </kbd>
        </button>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={onSearch}
          aria-label="Search"
        >
          <Search />
        </Button>
        {showPeriod && <PeriodSelect saved={savedPeriod} />}
        <Notifications
          orgId={current.id}
          slug={current.slug}
          count={openAlerts}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Help">
              <CircleHelp />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onSelect={onSearch}>
              <Search aria-hidden="true" /> Search
              <DropdownMenuShortcut>⌘K</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}>
              <Keyboard aria-hidden="true" /> Keyboard shortcuts
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={`/app/${current.slug}/help`}>
                <BookOpen aria-hidden="true" /> How scores and rankings work
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="bg-border mx-1 hidden h-6 w-px sm:block" />
        <OrgSwitcher current={current} orgs={orgs} />
        <UserMenu user={user} orgSlug={current.slug} />
      </div>

      <ShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        role={current.role}
      />
    </header>
  );
}

function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  if (!crumbs.length) return null;
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 sm:block">
      <ol className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li
              key={`${c.label}-${i}`}
              className="flex min-w-0 items-center gap-1.5"
            >
              {i > 0 && (
                <span aria-hidden="true" className="text-muted-foreground/50">
                  /
                </span>
              )}
              {c.href && !last ? (
                <Link
                  href={c.href}
                  className="hover:text-foreground truncate transition-colors"
                >
                  {c.label}
                </Link>
              ) : (
                <span
                  className={cn(
                    "truncate",
                    last && "text-foreground font-medium",
                  )}
                  aria-current={last ? "page" : undefined}
                >
                  {c.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The reporting period for every report page. Saved in a cookie; a link's ?p= still wins. */
function PeriodSelect({ saved }: { saved: PeriodKey }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [choice, setChoice] = useState<PeriodKey>(saved);
  const fromUrl = params.get("p");
  const current: PeriodKey = isPeriodKey(fromUrl) ? fromUrl : choice;
  const label = PERIODS.find((p) => p.key === current)?.label ?? "Last 30 days";

  const pick = (key: string) => {
    if (!isPeriodKey(key)) return;
    setChoice(key);
    document.cookie = `${PERIOD_COOKIE}=${key}; path=/; max-age=31536000; samesite=lax`;
    start(() => {
      if (params.has("p")) {
        const next = new URLSearchParams(params.toString());
        next.delete("p");
        const q = next.toString();
        router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
      } else {
        router.refresh();
      }
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("h-9 gap-2 font-normal", pending && "opacity-70")}
          aria-busy={pending}
        >
          <CalendarRange className="text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Reporting period: </span>
          <span className="hidden sm:inline">{label}</span>
          {/* Phones show the calendar alone, like the bar's other menus, so the bar fits 375px. */}
          <ChevronDown
            className="text-muted-foreground hidden sm:block"
            aria-hidden="true"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
          Reporting period
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current} onValueChange={pick}>
          {PERIODS.map((p) => (
            <DropdownMenuRadioItem key={p.key} value={p.key}>
              {p.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SEVERITY_DOT: Record<AlertPreview["severity"], string> = {
  high: "bg-alert",
  medium: "bg-review",
  low: "bg-muted-foreground",
};

function Notifications({
  orgId,
  slug,
  count,
}: {
  orgId: string;
  slug: string;
  count: number;
}) {
  const [items, setItems] = useState<AlertPreview[] | null>(null);
  const load = (open: boolean) => {
    if (open) void listOpenAlerts(orgId).then(setItems);
  };
  return (
    <DropdownMenu onOpenChange={load}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count ? `Alerts: ${count} open` : "Alerts"}
        >
          <Bell />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="bg-alert absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold text-white"
            >
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Open alerts</span>
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {count}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items === null ? (
          <p className="text-muted-foreground px-2 py-6 text-center text-sm">
            Loading…
          </p>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground px-2 py-6 text-center text-sm">
            No open alerts. Critical misses and serious compliance failures show
            up here.
          </p>
        ) : (
          items.map((a) => (
            <DropdownMenuItem key={a.id} asChild>
              <Link
                href={`/app/${slug}/calls/${a.callId}${
                  a.startMs != null ? `?t=${Math.floor(a.startMs / 1000)}` : ""
                }`}
                className="flex items-start gap-2.5"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    SEVERITY_DOT[a.severity],
                  )}
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="line-clamp-2 text-sm">{a.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {timeAgo(a.createdAt)}
                  </span>
                </span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/app/${slug}/alerts`} className="justify-center text-sm">
            View all alerts
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ShortcutsDialog({
  open,
  onOpenChange,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: ShellOrg["role"];
}) {
  const items = ALL_NAV_ITEMS.filter(
    (i) => i.shortcut && (!i.permission || can(role, i.permission)),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Press G, then the letter, to jump to a page.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid gap-1 text-sm">
          <div className="flex items-center justify-between py-1">
            <dt>Search and commands</dt>
            <dd>
              <Kbd>⌘K</Kbd> or <Kbd>Ctrl K</Kbd>
            </dd>
          </div>
          {items.map((i) => (
            <div
              key={i.label}
              className="flex items-center justify-between border-t py-1.5"
            >
              <dt>{i.label}</dt>
              <dd className="flex gap-1">
                {i.shortcut!.split(" ").map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="bg-muted text-muted-foreground rounded border px-1.5 py-0.5 font-mono text-[11px]">
      {children}
    </kbd>
  );
}
