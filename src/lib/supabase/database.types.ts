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
  /** Share of scored calls sent to the review queue for a human spot-check. */
  review_sample_pct: number;
  /** Agent ranking methodology (weights, minimum calls); see lib/performance/ranking. */
  ranking_settings: Json;
  /** Workspace profile from onboarding (all optional; see lib/validation/org). */
  agent_count: number | null;
  qa_analyst_count: number | null;
  supervisor_count: number | null;
  call_languages: CallLanguage[];
  call_source: RecordingSource | null;
  qa_coverage: QaCoverage | null;
  primary_goal: PrimaryGoal | null;
  contact_role: string | null;
  onboarded_at: string | null;
  created_by: string | null;
} & Timestamps;

export type CallLanguage = "sw" | "en" | "sheng" | "fr" | "other";
export type RecordingSource =
  "upload" | "avaya" | "genesys" | "cisco" | "3cx" | "asterisk" | "other";
export type QaCoverage = "none" | "under_2" | "2_to_5" | "5_to_10" | "over_10";
export type PrimaryGoal =
  "compliance" | "customer_experience" | "coaching" | "sales" | "efficiency";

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
  invoice_due_days: number;
  suspend_after_days: number;
  tax_label: string;
  tax_pct: number;
  setup_fee_usd: number;
  rescore_rate_pct: number;
  audio_retention_days: number;
  max_call_minutes: number;
  enterprise_from_calls: number;
  updated_by: string | null;
  updated_at: string;
};

export type PricingTierRow = {
  id: string;
  min_calls: number;
  max_calls: number | null;
  price_per_call_usd: number;
  /** USD per call by length band: 0-3, >3-6, >6-9, >9-12, >12 minutes. */
  band_rates_usd: number[];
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
  | "not_sampled"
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
  /** The agent's user id in Amazon Connect / Genesys Cloud, when imported from there. */
  platform_user_id: string | null;
  source: AgentSource;
  /** The team the agent works in; its department comes from the team. */
  team_id: string | null;
  archived: boolean;
} & Timestamps;

export type AgentSource =
  "manual" | "spreadsheet" | "amazon_connect" | "genesys_cloud";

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
  file_sha256: string | null;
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
  source: CallSource;
  connection_id: string | null;
  external_ref: string | null;
  audited: boolean;
  audit_reason: string | null;
  audio_expires_at: string | null;
  scorecard_version_id: string | null;
  grading_error: string | null;
  graded_at: string | null;
  /** The score that counts: the latest human review, else the latest AI score. */
  final_evaluation_id: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  /** Generated: occurred_at, else created_at. Reporting periods use it. */
  call_at: string;
  /** Why the customer called, a short label from grading (insights). */
  contact_reason: string | null;
  customer_sentiment: CustomerSentiment | null;
} & Timestamps;

export type CallSource = "upload" | "api" | "amazon_connect" | "genesys_cloud";

export type ApiKeyRow = {
  id: string;
  org_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes: string[];
  created_by: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export type PhoneConnectionRow = {
  id: string;
  org_id: string;
  kind: "amazon_connect" | "genesys_cloud";
  name: string;
  config: Json;
  secret_ciphertext: string;
  status: "active" | "paused" | "error";
  cursor: Json;
  last_synced_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  calls_received: number;
  created_by: string | null;
} & Timestamps;

export type AuditPeriod = "day" | "week" | "month";
export type AuditPolicyRow = {
  org_id: string;
  mode: "all" | "sample";
  sample_percent: number | null;
  cap_count: number | null;
  cap_period: AuditPeriod;
  agent_minimum: number | null;
  agent_minimum_period: AuditPeriod;
  min_duration_seconds: number;
  apply_to_uploads: boolean;
  updated_by: string | null;
  updated_at: string;
};

export type CallSourceRefRow = {
  call_id: string;
  org_id: string;
  data: Json;
  created_at: string;
};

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

export type EvaluationKind = "ai" | "human" | "calibration";
/**
 * What happened to an AI evaluation (see evaluation_list): the one that counts for its call is
 * ai, needs_review, disputed, approved or adjusted; an earlier one is superseded, and one made
 * while a reviewer's result stood is not_applied.
 */
export type EvaluationState =
  | "ai"
  | "needs_review"
  | "disputed"
  | "approved"
  | "adjusted"
  | "superseded"
  | "not_applied";
export type CriterionVerdict = "met" | "partial" | "not_met" | "not_applicable";
export type AlertStatus = "open" | "acknowledged" | "resolved";

export type ScorecardRow = {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  channel: CallChannel;
  current_version_id: string | null;
  is_default: boolean;
  archived: boolean;
  /** Departments the scorecard applies to; empty means every department. */
  department_ids: string[];
  /** Call types it applies to (direction such as "inbound", or a queue name); empty means all. */
  call_types: string[];
  /** Compliance rules the scorecard checks; empty means every active rule. */
  compliance_rule_ids: string[];
  created_by: string | null;
} & Timestamps;

export type ScorecardVersionRow = {
  id: string;
  scorecard_id: string;
  org_id: string;
  version: number;
  definition: Json;
  pass_threshold: number;
  max_score: number;
  /**
   * Calls made on or after this time are scored with this version. The epoch means every
   * call, whenever it was made (see EVERY_CALL in lib/scorecards/select).
   */
  effective_from: string;
  created_by: string | null;
  created_at: string;
};

export type EvaluationRow = {
  id: string;
  org_id: string;
  call_id: string;
  scorecard_version_id: string;
  transcript_id: string | null;
  kind: EvaluationKind;
  prompt_version: string | null;
  model: string | null;
  evaluator_id: string | null;
  total_score: number;
  max_score: number;
  score_pct: number;
  passed: boolean;
  auto_failed: boolean;
  needs_review: boolean;
  summary: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** For a human review: the evaluation it revised. */
  based_on_id: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  calibration_session_id: string | null;
  /** The score earned before any critical-failure rule was applied. */
  earned_pct: number | null;
  /** The scorecard's critical-failure rule, when one fired. */
  critical_rule: CriticalRule | null;
  /** A compliance rule that fails the call was failed. */
  compliance_failed: boolean;
  resolution: Resolution | null;
  coaching_tips: string[];
  created_at: string;
};

export type CriticalRule = "zero_score" | "fail_call";
export type Resolution =
  "resolved" | "partially_resolved" | "unresolved" | "unclear";

export type CriterionScoreRow = {
  id: string;
  evaluation_id: string;
  org_id: string;
  criterion_key: string;
  score: number;
  max_score: number;
  verdict: CriterionVerdict;
  reasoning: string | null;
  evidence: string | null;
  start_ms: number | null;
  end_ms: number | null;
  confidence: number | null;
  needs_review: boolean;
  /** Where the rule applied comes from: "Scorecard" or a reference document's title. */
  source: string | null;
  /** The requirement the verdict was judged against, as the AI read it. */
  requirement: string | null;
  /** On human/calibration scores: what the AI said, for agreement statistics. */
  ai_verdict: CriterionVerdict | null;
  /** The performance area of the criterion's scorecard section (communication, ...). */
  area: string | null;
};

export type AlertRow = {
  id: string;
  org_id: string;
  call_id: string;
  evaluation_id: string | null;
  criterion_key: string;
  title: string;
  severity: "high" | "medium" | "low";
  start_ms: number | null;
  status: AlertStatus;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type CustomerSentiment = "positive" | "neutral" | "negative";

export type CoachingStatus = "planned" | "completed" | "cancelled";

export type CoachingSessionRow = {
  id: string;
  org_id: string;
  agent_id: string;
  coach_id: string | null;
  status: CoachingStatus;
  scheduled_for: string | null;
  focus_keys: string[];
  call_ids: string[];
  agenda: string | null;
  outcome: string | null;
  completed_at: string | null;
  acknowledged_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type FocusAreaStatus = "active" | "achieved" | "dropped";

export type CoachingFocusAreaRow = {
  id: string;
  org_id: string;
  agent_id: string;
  criterion_key: string;
  label: string;
  status: FocusAreaStatus;
  target_pct: number;
  baseline_pct: number | null;
  session_id: string | null;
  created_by: string | null;
  created_at: string;
  closed_at: string | null;
};

export type CoachingNoteRow = {
  id: string;
  org_id: string;
  agent_id: string;
  call_id: string | null;
  session_id: string | null;
  author_id: string | null;
  body: string;
  shared_with_agent: boolean;
  created_at: string;
};

type Period = { p_org: string; p_from: string; p_to: string };

export type ReviewReason =
  "dispute" | "critical_miss" | "needs_review" | "manual" | "random_sample";
export type ReviewItemStatus = "open" | "done" | "dismissed";

export type ReviewQueueItemRow = {
  id: string;
  org_id: string;
  call_id: string;
  reason: ReviewReason;
  status: ReviewItemStatus;
  note: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  completed_by: string | null;
};

export type DisputeStatus = "open" | "upheld" | "rejected" | "withdrawn";

export type DisputeRow = {
  id: string;
  org_id: string;
  call_id: string;
  evaluation_id: string;
  criterion_key: string;
  raised_by: string | null;
  comment: string;
  status: DisputeStatus;
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type CalibrationSessionRow = {
  id: string;
  org_id: string;
  name: string;
  notes: string | null;
  status: "open" | "closed";
  due_at: string | null;
  created_by: string | null;
  created_at: string;
  closed_at: string | null;
};

export type CalibrationCallRow = {
  session_id: string;
  call_id: string;
  org_id: string;
  position: number;
};

export type CalibrationParticipantRow = {
  session_id: string;
  user_id: string;
  org_id: string;
};

export type SubscriptionStatus = "pilot" | "active" | "past_due" | "suspended";
export type BillingPeriod = "monthly" | "annual";
export type InvoiceStatus = "open" | "paid" | "void";
export type PaymentStatus = "pending" | "succeeded" | "failed" | "cancelled";
export type PaymentProviderId = "dpo" | "flutterwave" | "manual" | "test";
export type BillingCurrency = "USD" | "TZS";

export type SubscriptionRow = {
  org_id: string;
  status: SubscriptionStatus;
  billing_period: BillingPeriod;
  activated_at: string | null;
  activated_by: string | null;
  term_ends_at: string | null;
  past_due_since: string | null;
  billing_name: string | null;
  billing_email: string | null;
  tax_id: string | null;
  billing_address: string | null;
  preferred_currency: BillingCurrency;
} & Timestamps;

export type InvoiceRow = {
  id: string;
  org_id: string;
  number: string;
  period_start: string;
  period_end: string;
  status: InvoiceStatus;
  billing_period: BillingPeriod;
  calls: number;
  free_calls: number;
  price_per_call_usd: number;
  usage_usd: number;
  minimum_usd: number;
  minimum_applied: boolean;
  discount_pct: number;
  discount_usd: number;
  tax_label: string;
  tax_pct: number;
  tax_usd: number;
  total_usd: number;
  usd_to_tzs: number;
  bill_to: Json;
  issued_at: string;
  due_at: string;
  paid_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  band_lines: Json;
  rescore_calls: number;
  rescore_usd: number;
  setup_fee_usd: number;
};

export type PaymentRow = {
  id: string;
  org_id: string;
  invoice_id: string;
  provider: PaymentProviderId;
  provider_ref: string | null;
  amount: number;
  currency: BillingCurrency;
  status: PaymentStatus;
  checkout_url: string | null;
  failure_reason: string | null;
  note: string | null;
  raw: Json;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  last_checked_at: string | null;
};

export type UsageEventRow = {
  id: string;
  org_id: string;
  call_id: string | null;
  occurred_at: string;
  free: boolean;
  invoice_id: string | null;
  /** 0: up to 3 minutes … 4: over 12 minutes. */
  duration_band: number;
};

/** A call scored again after its first score (charged at the re-score rate on paid plans). */
export type RescoreEventRow = UsageEventRow;

export type ReferenceDocumentRow = {
  id: string;
  org_id: string;
  title: string;
  file_name: string;
  file_type: "pdf" | "docx" | "xlsx" | "csv" | "txt" | "md";
  size_bytes: number;
  content: string;
  char_count: number;
  active: boolean;
  /** sop, opening_script, closing_script or hold_procedure. */
  category: "sop" | "opening_script" | "closing_script" | "hold_procedure";
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DepartmentRow = {
  id: string;
  org_id: string;
  name: string;
  created_at: string;
};

export type TeamRow = {
  id: string;
  org_id: string;
  department_id: string | null;
  name: string;
  leader_name: string | null;
  created_at: string;
};

/** A person's own named view of a list page: its filters as a query string. */
export type SavedFilterRow = {
  id: string;
  org_id: string;
  user_id: string;
  page: "calls";
  name: string;
  query: string;
  created_at: string;
};

export type ComplianceCategory =
  | "verification"
  | "disclosure"
  | "accuracy"
  | "privacy"
  | "procedure"
  | "prohibited"
  | "escalation"
  | "other";
export type ComplianceSeverity = "critical" | "high" | "medium" | "low";
export type ComplianceStatus = "pass" | "fail" | "not_applicable" | "unclear";
export type FindingReview = "open" | "confirmed" | "disputed" | "dismissed";

export type ComplianceRuleRow = {
  id: string;
  org_id: string;
  key: string;
  title: string;
  description: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  recommended_action: string;
  /** Failing this rule fails the call. The QA score itself never changes. */
  fails_call: boolean;
  active: boolean;
  created_by: string | null;
} & Timestamps;

export type ComplianceFindingRow = {
  id: string;
  org_id: string;
  call_id: string;
  evaluation_id: string;
  rule_id: string | null;
  rule_key: string;
  rule_title: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  fails_call: boolean;
  recommended_action: string;
  status: ComplianceStatus;
  reasoning: string;
  /** Server-only (never granted to users), like criterion evidence. */
  evidence: string | null;
  start_ms: number | null;
  end_ms: number | null;
  confidence: number | null;
  review_status: FindingReview | null;
  /**
   * A reviewer's verdict where it differs from or settles the AI's result; reports count
   * coalesce(reviewed_status, status). The AI's status itself never changes.
   */
  reviewed_status: ComplianceStatus | null;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type CoachingActionStatus = "open" | "done" | "cancelled";

export type CoachingActionRow = {
  id: string;
  org_id: string;
  agent_id: string;
  session_id: string | null;
  criterion_key: string | null;
  title: string;
  due_on: string | null;
  status: CoachingActionStatus;
  feedback: string | null;
  assigned_by: string | null;
  completed_at: string | null;
} & Timestamps;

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
        Pick<CallRow, "org_id" | "original_filename"> &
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
      api_keys: Table<
        ApiKeyRow,
        Pick<ApiKeyRow, "org_id" | "name" | "prefix" | "key_hash"> &
          Partial<Omit<ApiKeyRow, "id">>
      >;
      phone_connections: Table<
        PhoneConnectionRow,
        Pick<
          PhoneConnectionRow,
          "org_id" | "kind" | "name" | "secret_ciphertext"
        > &
          Partial<Omit<PhoneConnectionRow, "id">>
      >;
      reference_documents: Table<
        ReferenceDocumentRow,
        Pick<
          ReferenceDocumentRow,
          | "org_id"
          | "title"
          | "file_name"
          | "file_type"
          | "size_bytes"
          | "content"
          | "char_count"
        > &
          Partial<Omit<ReferenceDocumentRow, "id">>
      >;
      audit_policies: Table<
        AuditPolicyRow,
        Pick<AuditPolicyRow, "org_id"> & Partial<AuditPolicyRow>
      >;
      call_source_refs: Table<
        CallSourceRefRow,
        Pick<CallSourceRefRow, "call_id" | "org_id"> & Partial<CallSourceRefRow>
      >;
      scorecards: Table<
        ScorecardRow,
        Pick<ScorecardRow, "org_id" | "name"> &
          Partial<Omit<ScorecardRow, "id">>
      >;
      scorecard_versions: Table<
        ScorecardVersionRow,
        Pick<
          ScorecardVersionRow,
          | "scorecard_id"
          | "org_id"
          | "version"
          | "definition"
          | "pass_threshold"
          | "max_score"
        > &
          Partial<ScorecardVersionRow>
      >;
      evaluations: Table<
        EvaluationRow,
        Pick<
          EvaluationRow,
          | "org_id"
          | "call_id"
          | "scorecard_version_id"
          | "total_score"
          | "max_score"
          | "score_pct"
          | "passed"
        > &
          Partial<EvaluationRow>
      >;
      criterion_scores: Table<
        CriterionScoreRow,
        Pick<
          CriterionScoreRow,
          | "evaluation_id"
          | "org_id"
          | "criterion_key"
          | "score"
          | "max_score"
          | "verdict"
        > &
          Partial<CriterionScoreRow>
      >;
      alerts: Table<
        AlertRow,
        Pick<AlertRow, "org_id" | "call_id" | "criterion_key" | "title"> &
          Partial<AlertRow>
      >;
      review_queue_items: Table<
        ReviewQueueItemRow,
        Pick<ReviewQueueItemRow, "org_id" | "call_id" | "reason"> &
          Partial<ReviewQueueItemRow>
      >;
      disputes: Table<
        DisputeRow,
        Pick<
          DisputeRow,
          "org_id" | "call_id" | "evaluation_id" | "criterion_key" | "comment"
        > &
          Partial<DisputeRow>
      >;
      calibration_sessions: Table<
        CalibrationSessionRow,
        Pick<CalibrationSessionRow, "org_id" | "name"> &
          Partial<CalibrationSessionRow>
      >;
      calibration_calls: Table<
        CalibrationCallRow,
        Pick<CalibrationCallRow, "session_id" | "call_id" | "org_id"> &
          Partial<CalibrationCallRow>
      >;
      calibration_participants: Table<
        CalibrationParticipantRow,
        CalibrationParticipantRow
      >;
      coaching_sessions: Table<
        CoachingSessionRow,
        Pick<CoachingSessionRow, "org_id" | "agent_id"> &
          Partial<CoachingSessionRow>
      >;
      coaching_focus_areas: Table<
        CoachingFocusAreaRow,
        Pick<
          CoachingFocusAreaRow,
          "org_id" | "agent_id" | "criterion_key" | "label"
        > &
          Partial<CoachingFocusAreaRow>
      >;
      coaching_notes: Table<
        CoachingNoteRow,
        Pick<CoachingNoteRow, "org_id" | "agent_id" | "body"> &
          Partial<CoachingNoteRow>
      >;
      coaching_actions: Table<
        CoachingActionRow,
        Pick<CoachingActionRow, "org_id" | "agent_id" | "title"> &
          Partial<CoachingActionRow>
      >;
      departments: Table<
        DepartmentRow,
        Pick<DepartmentRow, "org_id" | "name"> & Partial<DepartmentRow>
      >;
      teams: Table<
        TeamRow,
        Pick<TeamRow, "org_id" | "name"> & Partial<TeamRow>
      >;
      saved_filters: Table<
        SavedFilterRow,
        Pick<SavedFilterRow, "org_id" | "user_id" | "page" | "name" | "query">,
        never
      >;
      compliance_rules: Table<
        ComplianceRuleRow,
        Pick<ComplianceRuleRow, "org_id" | "key" | "title"> &
          Partial<ComplianceRuleRow>
      >;
      compliance_findings: Table<
        ComplianceFindingRow,
        Pick<
          ComplianceFindingRow,
          | "org_id"
          | "call_id"
          | "evaluation_id"
          | "rule_key"
          | "rule_title"
          | "category"
          | "severity"
          | "status"
        > &
          Partial<ComplianceFindingRow>
      >;
      subscriptions: Table<
        SubscriptionRow,
        Pick<SubscriptionRow, "org_id"> & Partial<SubscriptionRow>
      >;
      invoices: Table<InvoiceRow, Partial<InvoiceRow>>;
      payments: Table<
        PaymentRow,
        Pick<
          PaymentRow,
          "org_id" | "invoice_id" | "provider" | "amount" | "currency"
        > &
          Partial<PaymentRow>
      >;
      usage_events: Table<
        UsageEventRow,
        Pick<UsageEventRow, "org_id" | "free"> & Partial<UsageEventRow>
      >;
      rescore_events: Table<
        RescoreEventRow,
        Pick<RescoreEventRow, "org_id" | "free"> & Partial<RescoreEventRow>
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
      decide_audit: {
        Args: { p_call_id: string };
        Returns: { out_audited: boolean; out_reason: string }[];
      };
      audit_usage: {
        Args: { p_org: string; p_period: AuditPeriod };
        Returns: number | null;
      };
      audit_period_start: {
        Args: { p_org: string; p_period: AuditPeriod; p_now?: string };
        Returns: string;
      };
      replace_pricing_tiers: { Args: { p_tiers: Json }; Returns: undefined };
      update_billing_details: {
        Args: {
          p_org: string;
          p_name: string;
          p_email: string;
          p_tax_id: string;
          p_address: string;
          p_currency: BillingCurrency;
        };
        Returns: undefined;
      };
      activate_billing: {
        Args: { p_org: string; p_period: BillingPeriod };
        Returns: undefined;
      };
      create_invoice: {
        Args: { p_invoice: Json; p_expected_calls: number };
        Returns: string;
      };
      settle_payment: {
        Args: { p_payment: string; p_raw?: Json };
        Returns: boolean;
      };
      billing_allows_audit: {
        Args: { p_org: string; p_exclude_call?: string };
        Returns: "pilot_used" | "billing_paused" | null;
      };
      refresh_billing_status: {
        Args: { p_org: string };
        Returns: SubscriptionStatus;
      };
      analytics_summary: {
        Args: Period & { p_agent?: string | null };
        Returns: {
          calls: number;
          avg_pct: number | null;
          pass_rate: number | null;
          critical_misses: number;
          reviewed: number;
        }[];
      };
      /** The Overview's mix of audited calls: score tiers, sentiment, languages, call length. */
      overview_mix: {
        Args: Period & { p_agent?: string | null };
        Returns: {
          audited: number;
          avg_duration_ms: number | null;
          excellent: number;
          good: number;
          review: number;
          poor: number;
          positive: number;
          neutral: number;
          negative: number;
          flagged: number;
          languages: Json;
        }[];
      };
      analytics_trend: {
        Args: Period & { p_bucket: "day" | "week"; p_agent?: string | null };
        Returns: {
          bucket: string;
          calls: number;
          avg_pct: number;
          pass_rate: number;
        }[];
      };
      analytics_agents: {
        Args: Period;
        Returns: {
          agent_id: string | null;
          calls: number;
          avg_pct: number;
          pass_rate: number;
          critical_misses: number;
        }[];
      };
      analytics_criteria: {
        Args: Period & { p_agent?: string | null };
        Returns: {
          criterion_key: string;
          applicable: number;
          met: number;
          partial: number;
          not_met: number;
          points_pct: number | null;
        }[];
      };
      analytics_agent_criteria: {
        Args: Period;
        Returns: {
          agent_id: string;
          criterion_key: string;
          applicable: number;
          met: number;
        }[];
      };
      /** Per-agent sums for a period (calls without an agent left out). */
      agent_results: {
        Args: Period & {
          p_department?: string | null;
          p_team?: string | null;
          p_leader?: string | null;
          p_scorecard?: string | null;
          p_agent?: string | null;
        };
        Returns: {
          agent_id: string;
          calls: number;
          score_sum: number;
          passed_calls: number;
          checked_calls: number;
          breached_calls: number;
          critical_calls: number;
          communication_points: number;
          communication_max: number;
          resolution_points: number;
          resolution_max: number;
          sentiment_points: number;
          sentiment_calls: number;
          reviewed_calls: number;
        }[];
      };
      /** Score and compliance sums per day, week or month of the organization's local time. */
      score_trend: {
        Args: Period & {
          p_bucket: "day" | "week" | "month";
          p_department?: string | null;
          p_team?: string | null;
          p_agent?: string | null;
        };
        Returns: {
          bucket: string;
          calls: number;
          score_sum: number;
          checked_calls: number;
          breached_calls: number;
          critical_calls: number;
        }[];
      };
      /** Each criterion's verdicts and points for a period. */
      criterion_results: {
        Args: Period & {
          p_department?: string | null;
          p_team?: string | null;
          p_agent?: string | null;
        };
        Returns: {
          criterion_key: string;
          area: string | null;
          applicable: number;
          met: number;
          partial: number;
          not_met: number;
          points: number;
          max_points: number;
        }[];
      };
      agent_open_disputes: {
        Args: { p_org: string; p_agent: string; p_limit?: number };
        Returns: {
          id: string;
          call_id: string;
          criterion_key: string;
          created_at: string;
          /** Every open dispute on the agent's calls, past the limit too. */
          total: number;
        }[];
      };
      compliance_summary: {
        Args: Period & {
          p_department?: string | null;
          p_team?: string | null;
          p_agent?: string | null;
        };
        Returns: {
          rule_key: string;
          rule_title: string;
          severity: ComplianceSeverity;
          /** Results other than not applicable: passed, failed and unclear. */
          checked: number;
          passed: number;
          /** Failures still standing: not disputed or dismissed by a reviewer. */
          failed: number;
          unclear: number;
          /** Results a reviewer changed. */
          overruled: number;
          open_reviews: number;
        }[];
      };
      /** The All calls table with the dashboard's drill-downs; takes over from calls_page. */
      call_list: {
        Args: {
          p_org: string;
          p_list?: string;
          p_q?: string | null;
          p_from?: string | null;
          p_to?: string | null;
          p_agent?: string | null;
          p_department?: string | null;
          p_team?: string | null;
          p_status?: string | null;
          p_language?: string | null;
          p_compliance?: string | null;
          /** A criterion key: calls where it was not met or only partly met. */
          p_missed?: string | null;
          /** A compliance rule key: calls where the rule failed (after any review). */
          p_rule?: string | null;
          /** resolved, partial, unresolved, unclear or not_resolved. */
          p_resolution?: string | null;
          p_sort?: string;
          p_desc?: boolean;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          id: string;
          short_id: string;
          original_filename: string;
          external_ref: string | null;
          source: CallSource;
          status: CallStatus;
          call_at: string;
          duration_ms: number | null;
          languages: string[];
          agent_id: string | null;
          agent_name: string | null;
          department_name: string | null;
          score_pct: number | null;
          passed: boolean | null;
          critical: boolean | null;
          reviewed: boolean;
          compliance: "breach" | "review" | "passed" | "unchecked" | null;
          total: number;
        }[];
      };
      /** A period's quality figures, counted the way the All calls table filters. */
      quality_overview: {
        Args: Period & {
          p_department?: string | null;
          p_team?: string | null;
        };
        Returns: {
          /** Calls in the period, audited or not. */
          received: number;
          /** Scored or needing review: the Audited tab. The rest count audited calls only. */
          audited: number;
          scored: number;
          score_sum: number;
          critical: number;
          /** A compliance rule passed or failed (the Compliance page's checked calls). */
          checked: number;
          /** A rule failure that stands after review. */
          breached: number;
          compliance_review: number;
          compliance_passed: number;
          compliance_unchecked: number;
          resolved: number;
          partly_resolved: number;
          unresolved: number;
          resolution_unclear: number;
        }[];
      };
      /** One page of the AI evaluations made in a period, newest first unless sorted otherwise. */
      evaluation_list: {
        Args: Period & {
          /** A state, or reviewed (approved or adjusted), current (those that count) or earlier. */
          p_state?: string | null;
          /** passed, failed or critical, on the result that counts (the review's, if any). */
          p_result?: string | null;
          p_agent?: string | null;
          p_scorecard?: string | null;
          p_q?: string | null;
          /** date (when evaluated), score or agent. */
          p_sort?: string;
          p_desc?: boolean;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          evaluation_id: string;
          call_id: string;
          short_id: string;
          call_label: string;
          call_at: string;
          agent_id: string | null;
          agent_name: string | null;
          scorecard_name: string | null;
          scorecard_version: number | null;
          model: string | null;
          evaluated_at: string;
          /** The AI's own score. */
          ai_pct: number;
          /** The score that counts: the review's when there is one. */
          final_pct: number;
          passed: boolean;
          critical: boolean;
          state: EvaluationState;
          /** Criteria the review changed from the AI's result. */
          changes: number;
          /** Criteria the AI marked as unsure. */
          unsure: number;
          open_disputes: number;
          reviewer_id: string | null;
          reviewed_at: string | null;
          total: number;
        }[];
      };
      /** Counts for evaluation_list's period, agent and scorecard. */
      evaluation_summary: {
        Args: Period & { p_agent?: string | null; p_scorecard?: string | null };
        Returns: {
          evaluations: number;
          /** Earlier versions: superseded or not applied. */
          superseded: number;
          needs_review: number;
          disputed: number;
          approved: number;
          adjusted: number;
          ai_only: number;
          /** Evaluations that count with at least one criterion marked unsure. */
          unsure: number;
          critical: number;
        }[];
      };
      /** Completed sessions only: the agent's audited calls in the days before and after. */
      coaching_effect: {
        Args: { p_org: string; p_sessions: string[]; p_days?: number | null };
        Returns: {
          session_id: string;
          before_calls: number;
          before_score_sum: number;
          /** The session's focus criteria: scored (not "not applicable") and met. */
          before_applicable: number;
          before_met: number;
          after_calls: number;
          after_score_sum: number;
          after_applicable: number;
          after_met: number;
        }[];
      };
      daily_activity: {
        Args: {
          p_org: string;
          p_from: string;
          p_to: string;
          /** The organization's whole-hour offset from UTC, so days are local days. */
          p_offset_hours?: number;
        };
        Returns: {
          day: string;
          received: number;
          prepared: number;
          audited: number;
          scored: number;
          score_sum: number;
          critical: number;
        }[];
      };
      calls_page: {
        Args: {
          p_org: string;
          /** audited (scored or needing review) or waiting (everything else). */
          p_list?: string;
          p_q?: string | null;
          p_from?: string | null;
          p_to?: string | null;
          p_agent?: string | null;
          p_department?: string | null;
          /** Audited: passed, failed, critical, reviewed, needs_review. Waiting: preparing, ready, scoring, error, not_audited. */
          p_status?: string | null;
          p_language?: string | null;
          /** breach, review, passed or unchecked. */
          p_compliance?: string | null;
          /** date, duration, score or agent. */
          p_sort?: string;
          p_desc?: boolean;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          id: string;
          /** The first eight characters of the id, upper case: the call's short reference. */
          short_id: string;
          original_filename: string;
          external_ref: string | null;
          source: CallSource;
          status: CallStatus;
          call_at: string;
          duration_ms: number | null;
          languages: string[];
          agent_id: string | null;
          agent_name: string | null;
          department_name: string | null;
          score_pct: number | null;
          passed: boolean | null;
          critical: boolean | null;
          reviewed: boolean;
          /** breach, review, passed or unchecked; null when the call has no score. */
          compliance: "breach" | "review" | "passed" | "unchecked" | null;
          /** All matching calls, for paging. */
          total: number;
        }[];
      };
      team_performance: {
        Args: Period;
        Returns: {
          /** Null for calls whose agent has no team, or no agent. */
          team_id: string | null;
          agents: number;
          calls: number;
          score_sum: number;
          passed_calls: number;
          checked_calls: number;
          breached_calls: number;
          critical_calls: number;
        }[];
      };
      compliance_findings_page: {
        Args: Period & {
          /** review (open), failed, unclear, reviewed, or all. */
          p_view?: string;
          p_rule?: string | null;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          id: string;
          call_id: string;
          rule_key: string;
          rule_title: string;
          category: ComplianceCategory;
          severity: ComplianceSeverity;
          fails_call: boolean;
          status: ComplianceStatus;
          reasoning: string;
          start_ms: number | null;
          confidence: number | null;
          review_status: FindingReview | null;
          reviewed_status: ComplianceStatus | null;
          review_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          call_at: string;
          agent_id: string | null;
          agent_name: string | null;
          /** All matching findings, for paging. */
          total: number;
        }[];
      };
      compliance_overview: {
        Args: Period & {
          p_department?: string | null;
          p_team?: string | null;
          p_agent?: string | null;
        };
        Returns: {
          audited_calls: number;
          /** Calls with at least one rule passed or failed. */
          checked_calls: number;
          /** Calls with a failure still standing. */
          breached_calls: number;
          checks: number;
          failed_checks: number;
          unclear_checks: number;
          open_reviews: number;
          critical_calls: number;
        }[];
      };
      analytics_topics: {
        Args: Period & { p_agent?: string | null };
        Returns: {
          label: string;
          calls: number;
          avg_pct: number | null;
          negative: number;
          positive: number;
        }[];
      };
    };
    Enums: {
      org_role: OrgRole;
      industry: Industry;
      call_channel: CallChannel;
      call_status: CallStatus;
      call_source: CallSource;
      evaluation_kind: EvaluationKind;
      criterion_verdict: CriterionVerdict;
      alert_status: AlertStatus;
      review_reason: ReviewReason;
      review_item_status: ReviewItemStatus;
      dispute_status: DisputeStatus;
      coaching_status: CoachingStatus;
      subscription_status: SubscriptionStatus;
      billing_period: BillingPeriod;
      invoice_status: InvoiceStatus;
      payment_status: PaymentStatus;
      payment_provider: PaymentProviderId;
      compliance_category: ComplianceCategory;
      compliance_severity: ComplianceSeverity;
      compliance_status: ComplianceStatus;
      finding_review: FindingReview;
      coaching_action_status: CoachingActionStatus;
      ugc_kind: "video" | "photo";
      video_source: "mux" | "cloudflare" | "storage";
    };
    CompositeTypes: Record<string, never>;
  };
};
