import type { OrgRole } from "@/lib/supabase/database.types";

export const ROLES: readonly OrgRole[] = [
  "owner",
  "admin",
  "qa_lead",
  "supervisor",
  "agent",
  "viewer",
];

export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  qa_lead: "QA Lead",
  supervisor: "Supervisor",
  agent: "Agent",
  viewer: "Viewer",
};

export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  owner: "Full control, including billing and deleting the organization.",
  admin: "Manage members, settings, scorecards and integrations.",
  qa_lead: "Build scorecards, review and calibrate scores, resolve disputes.",
  supervisor: "Review their team's calls, coach agents, resolve disputes.",
  agent: "See only their own calls and scores; can dispute a score.",
  viewer: "Read-only access to dashboards and reports.",
};

/** UI-side permission map. The database (RLS) is the source of truth; this only hides controls. */
export const PERMISSIONS = {
  "org.manage": ["owner", "admin"],
  "org.delete": ["owner"],
  "billing.manage": ["owner"],
  "billing.view": ["owner", "admin"],
  "members.manage": ["owner", "admin"],
  "scorecards.manage": ["owner", "admin", "qa_lead"],
  "calls.upload": ["owner", "admin", "qa_lead", "supervisor"],
  "agents.manage": ["owner", "admin", "qa_lead"],
  "vocabulary.manage": ["owner", "admin", "qa_lead"],
  "integrations.manage": ["owner", "admin"],
  "calls.view_all": ["owner", "admin", "qa_lead", "supervisor", "viewer"],
  "reviews.score": ["owner", "admin", "qa_lead", "supervisor"],
  "disputes.resolve": ["owner", "admin", "qa_lead", "supervisor"],
  "disputes.raise": ["agent"],
  "coaching.manage": ["owner", "admin", "qa_lead", "supervisor"],
  "exports.create": ["owner", "admin", "qa_lead", "supervisor"],
} as const satisfies Record<string, readonly OrgRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(
  role: OrgRole | null | undefined,
  permission: Permission,
): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly OrgRole[]).includes(role);
}

/** Roles an actor may assign. Only owners can grant owner; admins cannot create owners. */
export function assignableRoles(actor: OrgRole): OrgRole[] {
  if (actor === "owner") return [...ROLES];
  if (actor === "admin") return ROLES.filter((r) => r !== "owner");
  return [];
}
