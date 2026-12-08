/**
 * Database types. Regenerate from the live schema with `npm run db:types` once a Supabase
 * project is linked; until then this file is maintained by hand to match supabase/migrations.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type OrgRole = "owner" | "admin" | "qa_lead" | "supervisor" | "agent" | "viewer";
export type Industry =
  | "bank"
  | "telecom"
  | "mobile_money"
  | "insurance"
  | "utility"
  | "healthcare"
  | "sacco"
  | "government"
  | "bpo"
  | "other";

type Timestamps = { created_at: string; updated_at: string };

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  locale: "en" | "sw";
  is_super_admin: boolean;
  last_org_id: string | null;
} & Timestamps;

export type OrganizationRow = {
  id: string;
  slug: string;
  name: string;
  industry: Industry;
  country: string;
  expected_monthly_calls: number;
  data_residency: "eu-central" | "af-south" | "in-country-tz" | "in-country-ke";
  retention_days_audio: number | null;
  pii_redaction_enabled: boolean;
  allowed_google_domain: string | null;
  default_locale: "en" | "sw";
  onboarding_step: "invite" | "scorecard" | "calls" | "done";
  created_by: string | null;
} & Timestamps;

export type OrgMemberRow = { org_id: string; user_id: string; role: OrgRole; created_at: string };

export type InvitationRow = {
  id: string;
  org_id: string;
  email: string;
  role: OrgRole;
  token_hash: string;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
  created_at: string;
};

export type AuditLogRow = {
  id: number;
  org_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Json;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
};

type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        ProfileRow,
        Pick<ProfileRow, "id" | "email"> & Partial<Omit<ProfileRow, "id" | "email">>,
        Partial<Pick<ProfileRow, "full_name" | "avatar_url" | "locale" | "last_org_id">>
      >;
      organizations: Table<
        OrganizationRow,
        Pick<OrganizationRow, "slug" | "name"> & Partial<OrganizationRow>
      >;
      org_members: Table<OrgMemberRow, Omit<OrgMemberRow, "created_at"> & { created_at?: string }>;
      invitations: Table<
        InvitationRow,
        Pick<InvitationRow, "org_id" | "email" | "role" | "token_hash"> & Partial<InvitationRow>
      >;
      audit_logs: Table<AuditLogRow, Pick<AuditLogRow, "action"> & Partial<Omit<AuditLogRow, "id">>>;
      auth_rate_limits: Table<
        { key: string; window_start: string; hits: number },
        { key: string; window_start: string; hits?: number }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      create_organization: {
        Args: { p_name: string; p_industry: Industry; p_country: string; p_expected_monthly_calls: number };
        Returns: OrganizationRow;
      };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      hit_rate_limit: { Args: { p_key: string; p_limit: number; p_window_seconds: number }; Returns: boolean };
      is_org_member: { Args: { p_org: string }; Returns: boolean };
      has_org_role: { Args: { p_org: string; p_roles: OrgRole[] }; Returns: boolean };
      is_super_admin: { Args: Record<string, never>; Returns: boolean };
    };
    Enums: { org_role: OrgRole; industry: Industry };
    CompositeTypes: Record<string, never>;
  };
};
