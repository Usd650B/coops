/**
 * Database types. Regenerate from the live schema with `npm run db:types` once a Supabase
 * project is linked; until then this file is maintained by hand to match supabase/migrations.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OrgRole =
  "owner" | "admin" | "qa_lead" | "supervisor" | "agent" | "viewer";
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

export type OrgMemberRow = {
  org_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
};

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

export type UgcAssetRow = {
  id: string;
  kind: "video" | "photo";
  title: string;
  person_name: string | null;
  person_role: string | null;
  company: string | null;
  video_source: "mux" | "cloudflare" | "storage" | null;
  playback_id: string | null;
  cloudflare_customer_code: string | null;
  storage_path: string | null;
  poster_path: string | null;
  captions_path: string | null;
  alt_text: string | null;
  width: number | null;
  height: number | null;
  blur_data_url: string | null;
  consent_confirmed: boolean;
  consent_note: string | null;
  published: boolean;
  sort_order: number;
  created_by: string | null;
} & Timestamps;

export type TestimonialRow = {
  id: string;
  quote: string;
  locale: "en" | "sw";
  person_name: string;
  person_role: string | null;
  company: string | null;
  photo_path: string | null;
  consent_confirmed: boolean;
  consent_note: string | null;
  published: boolean;
  sort_order: number;
  created_by: string | null;
} & Timestamps;

export type PricingSettingsRow = {
  id: boolean;
  free_pilot_calls: number;
  monthly_minimum_usd: number;
  annual_discount_pct: number;
  usd_to_tzs: number;
  calculator_max_calls: number;
  is_draft: boolean;
  updated_by: string | null;
  updated_at: string;
};

export type PricingTierRow = {
  id: string;
  min_calls: number;
  max_calls: number | null;
  price_per_call_usd: number;
  sort_order: number;
};

export type PricingPlanRow = {
  key: string;
  name_en: string;
  name_sw: string;
  tagline_en: string;
  tagline_sw: string;
  price_label_en: string;
  price_label_sw: string;
  features_en: string[];
  features_sw: string[];
  cta_label_en: string;
  cta_label_sw: string;
  cta_href: string;
  highlighted: boolean;
  sort_order: number;
};

export type DemoRequestRow = {
  id: string;
  name: string;
  email: string;
  company: string;
  country: string | null;
  monthly_calls: string | null;
  message: string | null;
  locale: string;
  status: "new" | "contacted" | "closed";
  created_at: string;
};

export type CallChannel = "voice" | "chat" | "whatsapp";
export type CallStatus =
  | "uploading"
  | "queued"
  | "transcribing"
  | "transcribed"
  | "grading"
  | "scored"
  | "needs_review"
  | "failed";

export type AgentRow = {
  id: string;
  org_id: string;
  user_id: string | null;
  display_name: string;
  external_id: string | null;
  filename_pattern: string | null;
  archived: boolean;
} & Timestamps;

export type UploadBatchRow = {
  id: string;
  org_id: string;
  source: "web" | "api";
  file_count: number;
  created_by: string | null;
  created_at: string;
};

export type CallRow = {
  id: string;
  org_id: string;
  batch_id: string | null;
  agent_id: string | null;
  channel: CallChannel;
  direction: "inbound" | "outbound" | null;
  queue: string | null;
  customer_ref: string | null;
  occurred_at: string | null;
  duration_ms: number | null;
  original_filename: string;
  storage_path: string | null;
  file_sha256: string;
  file_size: number | null;
  mime_type: string | null;
  audio_channels: number | null;
  status: CallStatus;
  failure_reason: string | null;
  transcription_job_id: string | null;
  languages: string[];
  billable: boolean;
  uploaded_by: string | null;
  transcribed_at: string | null;
  audio_deleted_at: string | null;
} & Timestamps;

export type TranscriptRow = {
  id: string;
  call_id: string;
  org_id: string;
  provider: string;
  provider_job_id: string | null;
  model: string | null;
  language_code: string | null;
  text: string;
  segments: Json;
  speaker_roles: Json;
  words_count: number;
  redacted: boolean;
  warnings: string[];
  raw: Json | null;
} & Timestamps;

export type CustomVocabularyRow = {
  id: string;
  org_id: string;
  term: string;
  category: string | null;
  created_by: string | null;
  created_at: string;
};

export type JobRunRow = {
  id: number;
  org_id: string;
  call_id: string | null;
  stage: string;
  status: "started" | "succeeded" | "failed";
  attempt: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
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
        Pick<ProfileRow, "id" | "email"> &
          Partial<Omit<ProfileRow, "id" | "email">>,
        Partial<
          Pick<
            ProfileRow,
            "full_name" | "avatar_url" | "locale" | "last_org_id"
          >
        >
      >;
      organizations: Table<
        OrganizationRow,
        Pick<OrganizationRow, "slug" | "name"> & Partial<OrganizationRow>
      >;
      org_members: Table<
        OrgMemberRow,
        Omit<OrgMemberRow, "created_at"> & { created_at?: string }
      >;
      invitations: Table<
        InvitationRow,
        Pick<InvitationRow, "org_id" | "email" | "role" | "token_hash"> &
          Partial<InvitationRow>
      >;
      audit_logs: Table<
        AuditLogRow,
        Pick<AuditLogRow, "action"> & Partial<Omit<AuditLogRow, "id">>
      >;
      ugc_assets: Table<
        UgcAssetRow,
        Pick<UgcAssetRow, "kind" | "title"> & Partial<Omit<UgcAssetRow, "id">>
      >;
      testimonials: Table<
        TestimonialRow,
        Pick<TestimonialRow, "quote" | "person_name"> &
          Partial<Omit<TestimonialRow, "id">>
      >;
      pricing_settings: Table<PricingSettingsRow, Partial<PricingSettingsRow>>;
      pricing_tiers: Table<
        PricingTierRow,
        Omit<PricingTierRow, "id"> & { id?: string }
      >;
      pricing_plans: Table<PricingPlanRow, PricingPlanRow>;
      demo_requests: Table<
        DemoRequestRow,
        Pick<DemoRequestRow, "name" | "email" | "company"> &
          Partial<Omit<DemoRequestRow, "id" | "created_at">>
      >;
      agents: Table<
        AgentRow,
        Pick<AgentRow, "org_id" | "display_name"> &
          Partial<Omit<AgentRow, "id">>
      >;
      upload_batches: Table<
        UploadBatchRow,
        Pick<UploadBatchRow, "org_id"> & Partial<Omit<UploadBatchRow, "id">>
      >;
      calls: Table<
        CallRow,
        Pick<CallRow, "org_id" | "original_filename" | "file_sha256"> &
          Partial<Omit<CallRow, "org_id">>
      >;
      transcripts: Table<
        TranscriptRow,
        Pick<TranscriptRow, "call_id" | "org_id" | "provider"> &
          Partial<Omit<TranscriptRow, "id">>
      >;
      custom_vocabulary: Table<
        CustomVocabularyRow,
        Pick<CustomVocabularyRow, "org_id" | "term"> &
          Partial<Omit<CustomVocabularyRow, "id">>
      >;
      job_runs: Table<
        JobRunRow,
        Pick<JobRunRow, "org_id" | "stage" | "status"> &
          Partial<Omit<JobRunRow, "id">>
      >;
      auth_rate_limits: Table<
        { key: string; window_start: string; hits: number },
        { key: string; window_start: string; hits?: number }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      create_organization: {
        Args: {
          p_name: string;
          p_industry: Industry;
          p_country: string;
          p_expected_monthly_calls: number;
        };
        Returns: OrganizationRow;
      };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      is_org_member: { Args: { p_org: string }; Returns: boolean };
      has_org_role: {
        Args: { p_org: string; p_roles: OrgRole[] };
        Returns: boolean;
      };
      is_super_admin: { Args: Record<string, never>; Returns: boolean };
      my_agent_id: { Args: { p_org: string }; Returns: string | null };
      replace_pricing_tiers: { Args: { p_tiers: Json }; Returns: undefined };
    };
    Enums: {
      org_role: OrgRole;
      industry: Industry;
      call_channel: CallChannel;
      call_status: CallStatus;
      ugc_kind: "video" | "photo";
      video_source: "mux" | "cloudflare" | "storage";
    };
    CompositeTypes: Record<string, never>;
  };
};
