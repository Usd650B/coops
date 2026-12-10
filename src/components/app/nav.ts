import {
  BarChart3,
  FileText,
  Headphones,
  LayoutDashboard,
  ListChecks,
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
        label: "Scorecards",
        href: (s) => `/app/${s}/settings/scorecards`,
        icon: ListChecks,
      },
      {
        label: "Documents",
        href: (s) => `/app/${s}/documents`,
        icon: FileText,
      },
      {
        label: "Settings",
        href: (s) => `/app/${s}/settings`,
        icon: Settings,
        shortcut: "G S",
      },
    ],
  },
];

export const CURRENT_PHASE = 7;
