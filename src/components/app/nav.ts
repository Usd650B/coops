import {
  BarChart3,
  FileText,
  Headphones,
  LayoutDashboard,
  Settings,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/orgs/roles";

export type NavItem = {
  label: string;
  href: (slug: string) => string;
  icon: LucideIcon;
  shortcut?: string;
  permission?: Permission;
  phase?: number; // feature lands in this build phase; shown but marked "Soon" until then
};

/**
 * The simplified product: bring calls in (upload or phone system), let Coops prepare and score
 * them against the scorecard and the company's reference documents, then read the reports.
 */
export const NAV_SECTIONS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      {
        label: "Dashboard",
        href: (s) => `/app/${s}`,
        icon: LayoutDashboard,
        shortcut: "G D",
      },
      {
        label: "Upload",
        href: (s) => `/app/${s}/calls/upload`,
        icon: Upload,
        shortcut: "G U",
        permission: "calls.upload",
      },
      {
        label: "Calls",
        href: (s) => `/app/${s}/calls`,
        icon: Headphones,
        shortcut: "G C",
      },
      {
        label: "Reports",
        href: (s) => `/app/${s}/reports`,
        icon: BarChart3,
        shortcut: "G R",
      },
    ],
  },
  {
    title: "Audit setup",
    items: [
      {
        label: "Documents",
        href: (s) => `/app/${s}/documents`,
        icon: FileText,
        shortcut: "G O",
      },
    ],
  },
];

/** Pinned to the bottom of the sidebar, next to the signed-in user. */
export const FOOTER_NAV: NavItem[] = [
  {
    label: "Settings",
    href: (s) => `/app/${s}/settings`,
    icon: Settings,
    shortcut: "G S",
  },
];

/** Every destination in the sidebar, for shortcuts and the command palette. */
export const ALL_NAV_ITEMS: NavItem[] = [
  ...NAV_SECTIONS.flatMap((s) => s.items),
  ...FOOTER_NAV,
];

export const CURRENT_PHASE = 7;
