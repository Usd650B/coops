import {
  Activity,
  BarChart3,
  Building2,
  ClipboardCheck,
  Gauge,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  ListChecks,
  ListOrdered,
  MessagesSquare,
  Network,
  Plug,
  ShieldCheck,
  Upload,
  UsersRound,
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
 * The application's navigation. Agents (who see only their own calls) get the overview, their
 * calls and their coaching; everything that compares people or sets the standard is for QA.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      {
        label: "Dashboard",
        href: (s) => `/app/${s}`,
        icon: LayoutDashboard,
        shortcut: "G D",
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Call auditing",
    items: [
      {
        label: "All calls",
        href: (s) => `/app/${s}/calls`,
        icon: Headphones,
        shortcut: "G C",
      },
      {
        label: "Upload calls",
        href: (s) => `/app/${s}/calls/upload`,
        icon: Upload,
        shortcut: "G U",
        permission: "calls.upload",
      },
      {
        label: "AI evaluations",
        href: (s) => `/app/${s}/evaluations`,
        icon: ClipboardCheck,
        shortcut: "G E",
        permission: "calls.view_all",
        usesPeriod: true,
      },
      {
        label: "QA scorecards",
        href: (s) => `/app/${s}/scorecards`,
        icon: ListChecks,
        shortcut: "G Q",
        permission: "calls.view_all",
      },
      {
        label: "Compliance",
        href: (s) => `/app/${s}/compliance`,
        icon: ShieldCheck,
        shortcut: "G K",
        permission: "calls.view_all",
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Performance",
    items: [
      {
        label: "Agent performance",
        href: (s) => `/app/${s}/agents`,
        icon: Gauge,
        shortcut: "G P",
        permission: "calls.view_all",
        usesPeriod: true,
      },
      {
        label: "Agent leaderboard",
        href: (s) => `/app/${s}/leaderboard`,
        icon: ListOrdered,
        shortcut: "G L",
        permission: "calls.view_all",
      },
      {
        label: "Teams & departments",
        href: (s) => `/app/${s}/teams`,
        icon: Network,
        shortcut: "G T",
        permission: "calls.view_all",
        usesPeriod: true,
      },
      {
        label: "Coaching",
        href: (s) => `/app/${s}/coaching`,
        icon: GraduationCap,
        shortcut: "G H",
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Intelligence",
    items: [
      {
        label: "Customer intelligence",
        href: (s) => `/app/${s}/insights`,
        icon: MessagesSquare,
        shortcut: "G I",
        permission: "calls.view_all",
        usesPeriod: true,
      },
      {
        label: "Service quality insights",
        href: (s) => `/app/${s}/analytics`,
        icon: Activity,
        shortcut: "G A",
        permission: "calls.view_all",
        usesPeriod: true,
      },
      {
        label: "Reports & analytics",
        href: (s) => `/app/${s}/reports`,
        icon: BarChart3,
        shortcut: "G R",
        permission: "calls.view_all",
        usesPeriod: true,
      },
    ],
  },
  {
    title: "Administration",
    items: [
      {
        label: "Team members",
        href: (s) => `/app/${s}/settings/members`,
        icon: UsersRound,
        shortcut: "G M",
        permission: "calls.view_all",
      },
      {
        label: "Integrations",
        href: (s) => `/app/${s}/settings/connections`,
        icon: Plug,
        permission: "integrations.manage",
      },
      {
        label: "Company settings",
        href: (s) => `/app/${s}/settings/organization`,
        icon: Building2,
        shortcut: "G S",
        permission: "org.manage",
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
    pattern: /^\/calls\/(?!upload$)[^/]+$/,
    section: "Call auditing",
    parent: "All calls",
    label: "Call audit",
  },
  {
    pattern: /^\/agents\/[^/]+$/,
    section: "Performance",
    parent: "Agent performance",
    label: "Agent profile",
  },
  {
    pattern: /^\/scorecards\/[^/]+$/,
    section: "Call auditing",
    parent: "QA scorecards",
    label: "Scorecard",
  },
  {
    pattern: /^\/documents(\/.*)?$/,
    section: "Call auditing",
    parent: "QA scorecards",
    label: "Reference documents",
  },
  {
    pattern: /^\/review$/,
    section: "Call auditing",
    parent: "AI evaluations",
    label: "Human review",
  },
  {
    pattern: /^\/calibration(\/.*)?$/,
    section: "Call auditing",
    parent: "AI evaluations",
    label: "Calibration",
  },
  { pattern: /^\/alerts$/, section: "Call auditing", label: "Alerts" },
  {
    pattern: /^\/coaching\/sessions\/[^/]+$/,
    section: "Performance",
    parent: "Coaching",
    label: "Coaching session",
  },
  {
    pattern: /^\/coaching\/agents\/[^/]+$/,
    section: "Performance",
    parent: "Coaching",
    label: "Agent coaching",
  },
  {
    pattern: /^\/help$/,
    section: "Help",
    label: "How scores and rankings work",
  },
  {
    pattern: /^\/settings\/account$/,
    section: "Administration",
    label: "Your account",
  },
  {
    pattern: /^\/settings\/agents$/,
    section: "Administration",
    label: "Agents",
  },
  {
    pattern: /^\/settings\/billing$/,
    section: "Administration",
    label: "Billing",
  },
  {
    pattern: /^\/settings\/audit-limits$/,
    section: "Administration",
    label: "Audit limits",
  },
  {
    pattern: /^\/settings\/vocabulary$/,
    section: "Administration",
    label: "Vocabulary",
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
