"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, type Permission } from "@/lib/orgs/roles";
import { isHiddenAppPath } from "@/lib/app/hidden";
import { cn } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";

const ITEMS: { label: string; path: string; permission?: Permission }[] = [
  { label: "Team members", path: "members" },
  { label: "Agents", path: "agents", permission: "agents.manage" },
  {
    label: "Integrations",
    path: "connections",
    permission: "integrations.manage",
  },
  { label: "Company settings", path: "organization", permission: "org.manage" },
  { label: "Audit limits", path: "audit-limits", permission: "org.manage" },
  { label: "Vocabulary", path: "vocabulary", permission: "vocabulary.manage" },
  { label: "Billing", path: "billing", permission: "billing.view" },
  { label: "Your account", path: "account" },
];

export function SettingsNav({ slug, role }: { slug: string; role: OrgRole }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Settings"
      className="flex gap-1 overflow-x-auto lg:flex-col"
    >
      {ITEMS.filter(
        (i) =>
          (!i.permission || can(role, i.permission)) &&
          // Parked settings pages send people to the overview, so they have no tab.
          !isHiddenAppPath(`/app/${slug}/settings/${i.path}`),
      ).map((item) => {
        const href = `/app/${slug}/settings/${item.path}`;
        const active = pathname.startsWith(href);
        return (
          <Link
            key={item.path}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm whitespace-nowrap",
              active
                ? "bg-muted text-foreground font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
