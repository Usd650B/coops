"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, type Permission } from "@/lib/orgs/roles";
import { cn } from "@/lib/utils";
import type { OrgRole } from "@/lib/supabase/database.types";

const ITEMS: { label: string; path: string; permission?: Permission }[] = [
  { label: "Account", path: "account" },
  { label: "Organization", path: "organization", permission: "org.manage" },
  { label: "Members", path: "members" },
  { label: "Scorecards", path: "scorecards" },
  { label: "Agents", path: "agents", permission: "agents.manage" },
  { label: "Vocabulary", path: "vocabulary", permission: "vocabulary.manage" },
  {
    label: "Phone systems",
    path: "connections",
    permission: "integrations.manage",
  },
  { label: "Audit limits", path: "audit-limits" },
  { label: "Billing", path: "billing", permission: "billing.view" },
  // Later phases: knowledge base, notifications
];

export function SettingsNav({ slug, role }: { slug: string; role: OrgRole }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Settings"
      className="flex gap-1 overflow-x-auto lg:flex-col"
    >
      {ITEMS.filter((i) => !i.permission || can(role, i.permission)).map(
        (item) => {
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
        },
      )}
    </nav>
  );
}
