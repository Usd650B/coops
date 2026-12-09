-- Phase 4: scorecards and AI grading.
--
-- A scorecard is a named list of criteria. Every edit publishes a new immutable version, so a
-- score always points at the exact criteria, model and prompt that produced it. Each audited
-- call is graded against its organization's default scorecard after transcription. Critical
-- (auto-fail) criteria that are missed zero the call and raise an alert.
--
-- Write paths: everything here is written by the server (service role) after a permission
-- check in a server action, or by background jobs. Signed-in users only read.

create type public.evaluation_kind as enum ('ai', 'human', 'calibration');
create type public.criterion_verdict as enum ('met', 'partial', 'not_met', 'not_applicable');
create type public.alert_status as enum ('open', 'acknowledged', 'resolved');

-- ---------------------------------------------------------------------------
-- Scorecards and their immutable versions
-- ---------------------------------------------------------------------------
create table public.scorecards (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  channel public.call_channel not null default 'voice',
  current_version_id uuid,
  is_default boolean not null default false,
  archived boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (is_default and archived))
);
create index scorecards_org_idx on public.scorecards (org_id, archived);
create unique index scorecards_one_default on public.scorecards (org_id) where is_default;
create trigger scorecards_updated_at before update on public.scorecards
  for each row execute function public.set_updated_at();

create table public.scorecard_versions (
  id uuid primary key default gen_random_uuid(),
  scorecard_id uuid not null references public.scorecards (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  version integer not null check (version >= 1),
  definition jsonb not null,               -- { sections: [{ title, criteria: [...] }] }, Zod-checked
  pass_threshold numeric(5, 2) not null check (pass_threshold between 0 and 100),
  max_score numeric(8, 2) not null check (max_score > 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (scorecard_id, version)
);
create index scorecard_versions_scorecard_idx on public.scorecard_versions (scorecard_id, version desc);

alter table public.scorecards
  add constraint scorecards_current_version_fk
  foreign key (current_version_id) references public.scorecard_versions (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Evaluations (one per grading run; the newest one is the call's score)
-- ---------------------------------------------------------------------------
create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid not null references public.calls (id) on delete cascade,
  scorecard_version_id uuid not null references public.scorecard_versions (id) on delete restrict,
  transcript_id uuid references public.transcripts (id) on delete set null,
  kind public.evaluation_kind not null default 'ai',
  prompt_version text,                     -- grading prompt id from the code (AI only)
  model text,                              -- exact model id that produced the score (AI only)
  evaluator_id uuid references auth.users (id) on delete set null,  -- human reviews
  total_score numeric(8, 2) not null check (total_score >= 0),
  max_score numeric(8, 2) not null check (max_score > 0),
  score_pct numeric(5, 2) not null check (score_pct between 0 and 100),
  passed boolean not null,
  auto_failed boolean not null default false,
  needs_review boolean not null default false,
  summary text check (summary is null or char_length(summary) <= 2000),
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);
create index evaluations_call_idx on public.evaluations (call_id, created_at desc);
create index evaluations_org_idx on public.evaluations (org_id, created_at desc);

create table public.criterion_scores (
  id uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null references public.evaluations (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  criterion_key text not null check (char_length(criterion_key) between 1 and 64),
  score numeric(8, 2) not null check (score >= 0),
  max_score numeric(8, 2) not null check (max_score >= 0),
  verdict public.criterion_verdict not null,
  reasoning text check (reasoning is null or char_length(reasoning) <= 2000),
  evidence text check (evidence is null or char_length(evidence) <= 1000),
  start_ms integer check (start_ms is null or start_ms >= 0),
  end_ms integer check (end_ms is null or end_ms >= 0),
  confidence numeric(3, 2) check (confidence is null or confidence between 0 and 1),
  needs_review boolean not null default false,
  unique (evaluation_id, criterion_key)
);

-- ---------------------------------------------------------------------------
-- Alerts (a missed critical criterion)
-- ---------------------------------------------------------------------------
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid not null references public.calls (id) on delete cascade,
  evaluation_id uuid references public.evaluations (id) on delete set null,
  criterion_key text not null,
  title text not null check (char_length(title) between 1 and 200),
  severity text not null default 'high' check (severity in ('high', 'medium', 'low')),
  start_ms integer,
  status public.alert_status not null default 'open',
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (call_id, criterion_key)
);
create index alerts_org_status_idx on public.alerts (org_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Calls: which scorecard graded them and why grading did not finish
-- ---------------------------------------------------------------------------
alter table public.calls
  add column scorecard_version_id uuid references public.scorecard_versions (id) on delete set null,
  add column grading_error text check (grading_error is null or char_length(grading_error) <= 500),
  add column graded_at timestamptz;

-- ---------------------------------------------------------------------------
-- Row-level security: members read; agents read only what belongs to their own calls.
-- ---------------------------------------------------------------------------
alter table public.scorecards enable row level security;
alter table public.scorecard_versions enable row level security;
alter table public.evaluations enable row level security;
alter table public.criterion_scores enable row level security;
alter table public.alerts enable row level security;

create policy scorecards_select on public.scorecards for select to authenticated
  using (public.is_org_member(org_id));
create policy scorecard_versions_select on public.scorecard_versions for select to authenticated
  using (public.is_org_member(org_id));
create policy evaluations_select on public.evaluations for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id));
create policy criterion_scores_select on public.criterion_scores for select to authenticated
  using (exists (select 1 from public.evaluations e where e.id = evaluation_id));
create policy alerts_select on public.alerts for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id));

revoke insert, update, delete on public.scorecards from authenticated, anon;
revoke insert, update, delete on public.scorecard_versions from authenticated, anon;
revoke insert, update, delete on public.evaluations from authenticated, anon;
revoke insert, update, delete on public.criterion_scores from authenticated, anon;
revoke insert, update, delete on public.alerts from authenticated, anon;
