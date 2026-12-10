import type { OrgRole } from "@/lib/supabase/database.types";

export const ROLES: readonly OrgRole[] = [
  "owner",
  "admin",
  "qa_lead",
  "supervisor",
  "agent",
  "viewer",
];

/**
 * Coops currently has two user types: Admin and QA analyst. The account owner is shown as an
 * Admin (and keeps billing and deleting the organization). The other database roles stay so
 * they can come back later, but can no longer be assigned.
 */
export const ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Admin",
  admin: "Admin",
  qa_lead: "QA analyst",
  supervisor: "QA analyst",
  agent: "Agent",
  viewer: "QA analyst",
};

export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  owner: "Everything, including billing and deleting the organization.",
  admin:
    "Everything: members, phone systems, scorecards, documents and reports.",
  qa_lead:
    "Upload calls, manage scorecards and reference documents, and read every report.",
  supervisor: "Read and score calls.",
  agent: "See only their own calls.",
  viewer: "Read-only access to reports.",
};

/** The roles shown when inviting or changing a member. */
export const ASSIGNABLE_ROLES: readonly OrgRole[] = ["admin", "qa_lead"];

/** UI-side permission map. The database (RLS) is the source of truth; this only hides controls. */
export const PERMISSIONS = {
  "org.manage": ["owner", "admin"],
  "org.delete": ["owner"],
  "billing.manage": ["owner"],
  "billing.view": ["owner", "admin"],
  "members.manage": ["owner", "admin"],
  "scorecards.manage": ["owner", "admin", "qa_lead"],
  "documents.manage": ["owner", "admin", "qa_lead"],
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

/** Roles an actor may assign: Admin or QA analyst, and only by an owner or admin. */
export function assignableRoles(actor: OrgRole): OrgRole[] {
  if (actor === "owner" || actor === "admin") return [...ASSIGNABLE_ROLES];
  return [];
}
