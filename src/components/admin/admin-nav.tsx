"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Inbox,
  LayoutDashboard,
  Quote,
  Receipt,
  Tags,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Count shown beside the label, such as enquiries waiting for a reply. */
  count?: "enquiries" | "overdue";
};

const GROUPS: { title: string | null; items: Item[] }[] = [
  {
    title: null,
    items: [{ href: "/admin", label: "Overview", icon: LayoutDashboard }],
  },
  {
    title: "Customers",
    items: [
      { href: "/admin/workspaces", label: "Workspaces", icon: Building2 },
      {
        href: "/admin/billing",
        label: "Billing",
        icon: Receipt,
        count: "overdue",
      },
    ],
  },
  {
    title: "Sales",
    items: [
      {
        href: "/admin/demo-requests",
        label: "Enquiries",
        icon: Inbox,
        count: "enquiries",
      },
    ],
  },
  {
    title: "Website",
    items: [
      { href: "/admin/pricing", label: "Pricing", icon: Tags },
      { href: "/admin/testimonials", label: "Testimonials", icon: Quote },
    ],
  },
];

const ITEMS = GROUPS.flatMap((g) => g.items);

export type AdminCounts = { enquiries: number; overdue: number };

function isActive(pathname: string, href: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** The admin sidebar, shown from the lg breakpoint up. */
export function AdminSidebar({
  counts,
  user,
}: {
  counts: AdminCounts;
  user: { name: string | null; email: string };
}) {
  const pathname = usePathname();
  return (
    <aside className="bg-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r lg:flex">
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <Link href="/admin" aria-label="Coops admin, overview">
          <Logo />
        </Link>
        <span className="bg-brand-soft text-brand-ink rounded-md px-1.5 py-0.5 text-xs font-medium">
          Admin
        </span>
      </div>
      <nav aria-label="Admin" className="flex-1 overflow-y-auto px-3 py-4">
        {GROUPS.map((g) => (
          <div key={g.title ?? "top"} className="mb-5 last:mb-0">
            {g.title && (
              <p className="text-muted-foreground mb-1 px-2 text-xs font-medium">
                {g.title}
              </p>
            )}
            <ul className="grid gap-0.5">
              {g.items.map((item) => {
                const active = isActive(pathname, item.href);
                const n = item.count ? counts[item.count] : 0;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
                        active
                          ? "bg-sidebar-accent text-foreground font-medium"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                      )}
                    >
                      <item.icon className="size-4 shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {n > 0 && (
                        <span
                          className={cn(
                            "min-w-5 rounded-full px-1.5 text-center text-xs font-medium tabular-nums",
                            item.count === "overdue"
                              ? "bg-alert/10 text-alert"
                              : "bg-brand text-white",
                          )}
                        >
                          {n}
                          <span className="sr-only">
                            {item.count === "overdue"
                              ? " overdue invoices"
                              : " new enquiries"}
                          </span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="grid gap-3 border-t p-3">
        <Link
          href="/app"
          className="text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60 flex h-8 items-center gap-2.5 rounded-md px-2 text-sm"
        >
          <ArrowLeft className="size-4" />
          Back to the app
        </Link>
        <div className="grid min-w-0 px-2 text-xs">
          <span className="truncate font-medium">
            {user.name || user.email}
          </span>
          <span className="text-muted-foreground truncate">
            Signed in as super admin
          </span>
        </div>
      </div>
    </aside>
  );
}

/** The admin navigation below the lg breakpoint: a bar with the logo and a row of tabs. */
export function AdminTopNav({ counts }: { counts: AdminCounts }) {
  const pathname = usePathname();
  return (
    <div className="bg-background sticky top-0 z-20 border-b lg:hidden">
      <div className="flex h-12 items-center gap-2 px-4">
        <Link href="/admin" aria-label="Coops admin, overview">
          <Logo />
        </Link>
        <span className="bg-brand-soft text-brand-ink rounded-md px-1.5 py-0.5 text-xs font-medium">
          Admin
        </span>
        <Link
          href="/app"
          className="text-muted-foreground hover:text-foreground ml-auto text-sm"
        >
          Back to the app
        </Link>
      </div>
      <nav
        aria-label="Admin"
        className="flex gap-1 overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const n = item.count ? counts[item.count] : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap",
                active
                  ? "border-foreground text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground border-transparent",
              )}
            >
              {item.label}
              {n > 0 && (
                <span className="text-brand-ink text-xs tabular-nums">{n}</span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
