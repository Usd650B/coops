"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { can, type Permission } from "@/lib/orgs/roles";
import { isHiddenAppPath } from "@/lib/app/hidden";
import { SETTINGS_MENU_COOKIE } from "@/lib/app/settings-menu";
import { cn } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";

type Item = { label: string; path: string; permission?: Permission };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Workspace",
    items: [
      { label: "General", path: "organization", permission: "org.manage" },
      { label: "Team members", path: "members" },
      { label: "Agents", path: "agents", permission: "agents.manage" },
      { label: "Audit limits", path: "audit-limits", permission: "org.manage" },
      {
        label: "Vocabulary",
        path: "vocabulary",
        permission: "vocabulary.manage",
      },
    ],
  },
  {
    title: "Integrations",
    items: [
      {
        label: "Phone systems",
        path: "connections",
        permission: "integrations.manage",
      },
    ],
  },
  {
    title: "Billing",
    items: [
      {
        label: "Plan and invoices",
        path: "billing",
        permission: "billing.view",
      },
    ],
  },
  { title: "Account", items: [{ label: "Your account", path: "account" }] },
];

function useGroups(slug: string, role: OrgRole) {
  return GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(
      (i) =>
        (!i.permission || can(role, i.permission)) &&
        // Parked settings pages send people to the overview, so they get no entry.
        !isHiddenAppPath(`/app/${slug}/settings/${i.path}`),
    ),
  })).filter((g) => g.items.length > 0);
}

/** Left-hand settings menu on large screens. It folds away to a thin rail and remembers that. */
export function SettingsMenu({
  slug,
  role,
  defaultOpen,
}: {
  slug: string;
  role: OrgRole;
  defaultOpen: boolean;
}) {
  const pathname = usePathname();
  const groups = useGroups(slug, role);
  const [open, setOpen] = useState(defaultOpen);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    document.cookie = `${SETTINGS_MENU_COOKIE}=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <aside
      className={cn(
        "bg-sidebar sticky top-14 hidden h-[calc(100dvh-3.5rem)] shrink-0 flex-col border-r transition-[width] duration-200 lg:flex print:hidden",
        open ? "w-60" : "w-12",
      )}
    >
      <div
        className={cn(
          "flex h-12 items-center border-b",
          open ? "justify-between pr-2 pl-5" : "justify-center",
        )}
      >
        {open && <span className="text-sm font-medium">Settings</span>}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="settings-menu"
          aria-label={open ? "Close settings menu" : "Open settings menu"}
          title={open ? "Close menu" : "Open menu"}
          className="text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-ring/50 grid size-8 place-items-center rounded-md outline-none focus-visible:ring-[3px]"
        >
          {open ? (
            <PanelLeftClose className="size-4" />
          ) : (
            <PanelLeftOpen className="size-4" />
          )}
        </button>
      </div>
      <nav
        id="settings-menu"
        aria-label="Settings"
        hidden={!open}
        className="flex-1 overflow-y-auto px-3 py-4"
      >
        {groups.map((g) => (
          <div key={g.title} className="mb-5 last:mb-0">
            <p className="text-muted-foreground mb-1.5 px-2 text-xs">
              {g.title}
            </p>
            <ul className="grid gap-0.5">
              {g.items.map((item) => {
                const href = `/app/${slug}/settings/${item.path}`;
                const active = pathname.startsWith(href);
                return (
                  <li key={item.path}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "block rounded-md px-2 py-1.5 text-sm transition-colors",
                        active
                          ? "bg-sidebar-accent text-foreground font-medium"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}

/** The same menu as a scrolling row of tabs on small screens. */
export function SettingsTabs({ slug, role }: { slug: string; role: OrgRole }) {
  const pathname = usePathname();
  const items = useGroups(slug, role).flatMap((g) => g.items);
  return (
    <nav
      aria-label="Settings"
      className="-mx-4 mb-8 [scrollbar-width:none] overflow-x-auto border-b [&::-webkit-scrollbar]:hidden px-4 sm:-mx-8 sm:px-8 lg:hidden"
    >
      <ul className="flex gap-5">
        {items.map((item) => {
          const href = `/app/${slug}/settings/${item.path}`;
          const active = pathname.startsWith(href);
          return (
            <li key={item.path}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px block border-b-2 py-3 text-sm whitespace-nowrap",
                  active
                    ? "border-foreground text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
