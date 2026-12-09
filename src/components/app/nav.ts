import {
  BarChart3,
  ClipboardCheck,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  Lightbulb,
  Scale,
  Settings,
  ShieldAlert,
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
        label: "Calls",
        href: (s) => `/app/${s}/calls`,
        icon: Headphones,
        shortcut: "G C",
        phase: 3,
      },
      {
        label: "Upload",
        href: (s) => `/app/${s}/calls/upload`,
        icon: Upload,
        shortcut: "G U",
        permission: "calls.upload",
        phase: 3,
      },
      {
        label: "Review queue",
        href: (s) => `/app/${s}/review`,
        icon: ClipboardCheck,
        shortcut: "G R",
        permission: "reviews.score",
        phase: 4,
      },
      {
        label: "Alerts",
        href: (s) => `/app/${s}/alerts`,
        icon: ShieldAlert,
        phase: 4,
      },
    ],
  },
  {
    title: "Improve",
    items: [
      {
        label: "Coaching",
        href: (s) => `/app/${s}/coaching`,
        icon: GraduationCap,
        phase: 6,
      },
      {
        label: "Calibration",
        href: (s) => `/app/${s}/calibration`,
        icon: Scale,
        permission: "reviews.score",
        phase: 5,
      },
      {
        label: "Analytics",
        href: (s) => `/app/${s}/analytics`,
        icon: BarChart3,
        phase: 6,
      },
      {
        label: "Insights",
        href: (s) => `/app/${s}/insights`,
        icon: Lightbulb,
        phase: 6,
      },
    ],
  },
  {
    title: "Configure",
    items: [
      {
        label: "Settings",
        href: (s) => `/app/${s}/settings`,
        icon: Settings,
        shortcut: "G S",
      },
    ],
  },
];

export const CURRENT_PHASE = 3;
