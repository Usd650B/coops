import {
  BarChart3,
  FileStack,
  Headphones,
  LayoutDashboard,
  ListOrdered,
  Settings,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/orgs/roles";

export type NavItem = {
  label: string;
  href: (slug: string) => string;
  icon: LucideIcon;
  shortcut?: string;
  permission?: Permission;
  /** Pages that read the reporting period from the top bar. */
  usesPeriod?: boolean;
};

export type NavSection = { title: string; items: NavItem[] };

/**
 * The application's navigation: operations (what happens to calls each day), intelligence (how
 * agents and the team are doing) and governance (the standard calls are scored against). Agents,
 * who see only their own calls, get the overview and their calls.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Operations",
    items: [
      {
        label: "Overview",
        href: (s) => `/app/${s}`,
        icon: LayoutDashboard,
        shortcut: "G D",
      },
      {
        label: "Audit pipeline",
        href: (s) => `/app/${s}/calls/upload`,
        icon: Workflow,
        shortcut: "G U",
        permission: "calls.upload",
      },
      {
        label: "Call library",
        href: (s) => `/app/${s}/calls`,
        icon: Headphones,
        shortcut: "G C",
      },
    ],
  },
  {
    title: "Intelligence",
    items: [
      {
        label: "Leaderboard",
        href: (s) => `/app/${s}/leaderboard`,
        icon: ListOrdered,
        shortcut: "G L",
        permission: "calls.view_all",
      },
      {
        label: "QA reports",
        href: (s) => `/app/${s}/reports`,
        icon: BarChart3,
        shortcut: "G R",
        permission: "calls.view_all",
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Governance",
    items: [
      {
        label: "Scorecard & SOPs",
        href: (s) => `/app/${s}/scorecards`,
        icon: FileStack,
        shortcut: "G Q",
        permission: "calls.view_all",
      },
      {
        label: "Settings",
        href: (s) => `/app/${s}/settings`,
        icon: Settings,
        shortcut: "G S",
        permission: "calls.view_all",
      },
    ],
  },
];

/** Every destination in the sidebar, for shortcuts, breadcrumbs and the command palette. */
export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

/** Pages reached from inside other pages, named for the breadcrumb. */
const SUB_PAGES: {
  pattern: RegExp;
  section: string;
  parent?: string;
  label: string;
}[] = [
  {
    pattern: /^\/calls\/(?!upload$)[^/]+(\/report)?$/,
    section: "Operations",
    parent: "Call library",
    label: "Call audit",
  },
  {
    pattern: /^\/scorecards\/[^/]+$/,
    section: "Governance",
    parent: "Scorecard & SOPs",
    label: "Scorecard",
  },
  {
    pattern: /^\/documents(\/.*)?$/,
    section: "Governance",
    parent: "Scorecard & SOPs",
    label: "Reference documents",
  },
  {
    pattern: /^\/help$/,
    section: "Help",
    label: "How scores and rankings work",
  },
  {
    pattern: /^\/settings\/account$/,
    section: "Governance",
    parent: "Settings",
    label: "Your account",
  },
  {
    pattern: /^\/settings\/members$/,
    section: "Governance",
    parent: "Settings",
    label: "Team members",
  },
  {
    pattern: /^\/settings\/agents$/,
    section: "Governance",
    parent: "Settings",
    label: "Agents",
  },
  {
    pattern: /^\/settings\/billing$/,
    section: "Governance",
    parent: "Settings",
    label: "Plan and invoices",
  },
  {
    pattern: /^\/settings\/connections$/,
    section: "Governance",
    parent: "Settings",
    label: "Phone systems",
  },
  {
    pattern: /^\/settings\/organization$/,
    section: "Governance",
    parent: "Settings",
    label: "General",
  },
];

export type Crumb = { label: string; href?: string };

/** The breadcrumb for an app path: its sidebar section, then the page, then any sub-page. */
export function breadcrumbFor(pathname: string, slug: string): Crumb[] {
  const base = `/app/${slug}`;
  const rest = pathname.startsWith(base)
    ? pathname.slice(base.length) || "/"
    : pathname;
  const sub = SUB_PAGES.find((p) => p.pattern.test(rest));
  if (sub) {
    const parent = sub.parent
      ? ALL_NAV_ITEMS.find((i) => i.label === sub.parent)
      : undefined;
    return [
      { label: sub.section },
      ...(parent ? [{ label: parent.label, href: parent.href(slug) }] : []),
      { label: sub.label },
    ];
  }
  const item = activeItem(pathname, slug);
  if (!item) return [];
  const section = NAV_SECTIONS.find((s) => s.items.includes(item));
  return [
    ...(section ? [{ label: section.title }] : []),
    { label: item.label },
  ];
}

/** The sidebar item a path belongs to: a sub-page's parent, else the longest matching link. */
export function activeItem(
  pathname: string,
  slug: string,
): NavItem | undefined {
  const base = `/app/${slug}`;
  const rest = pathname.startsWith(base)
    ? pathname.slice(base.length) || "/"
    : pathname;
  const sub = SUB_PAGES.find((p) => p.pattern.test(rest));
  if (sub?.parent) return ALL_NAV_ITEMS.find((i) => i.label === sub.parent);
  if (sub) return undefined;
  let best: NavItem | undefined;
  let bestLen = -1;
  for (const item of ALL_NAV_ITEMS) {
    const href = item.href(slug);
    const match =
      href === `/app/${slug}`
        ? pathname === href
        : pathname === href || pathname.startsWith(`${href}/`);
    if (match && href.length > bestLen) {
      best = item;
      bestLen = href.length;
    }
  }
  return best;
}
