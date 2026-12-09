-- Phase 5: human review of AI scores, the review queue, agent disputes and calibration.
-- As in phase 4, members read through RLS and every write goes through the service role
-- after an explicit permission check in the app.

-- ---------------------------------------------------------------------------
-- Which evaluation counts. A human review replaces the AI score as the call's final score;
-- the AI evaluation is kept for the record and for agreement statistics.
-- ---------------------------------------------------------------------------
alter table public.calls
  add column final_evaluation_id uuid references public.evaluations (id) on delete set null,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users (id) on delete set null;

alter table public.evaluations
  add column based_on_id uuid references public.evaluations (id) on delete set null,
  add column acknowledged_at timestamptz,
  add column acknowledged_by uuid references auth.users (id) on delete set null;

-- What the AI said for the criterion, stored on human/calibration scores for agreement stats.
alter table public.criterion_scores
  add column ai_verdict public.criterion_verdict;

-- Existing scored calls: their latest evaluation is the final one.
update public.calls c
set final_evaluation_id = (
  select e.id from public.evaluations e
  where e.call_id = c.id order by e.created_at desc limit 1
)
where c.final_evaluation_id is null
  and exists (select 1 from public.evaluations e where e.call_id = c.id);

-- ---------------------------------------------------------------------------
-- Review queue
-- ---------------------------------------------------------------------------
create type public.review_reason as enum
  ('dispute', 'critical_miss', 'needs_review', 'manual', 'random_sample');
create type public.review_item_status as enum ('open', 'done', 'dismissed');

create table public.review_queue_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid not null references public.calls (id) on delete cascade,
  reason public.review_reason not null,
  status public.review_item_status not null default 'open',
  note text check (note is null or char_length(note) <= 300),
  assigned_to uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null
);
create unique index review_queue_one_open
  on public.review_queue_items (call_id, reason) where status = 'open';
create index review_queue_org_idx
  on public.review_queue_items (org_id, status, created_at);

-- Share of scored calls sent for a human spot-check.
alter table public.organizations
  add column review_sample_pct smallint not null default 5
    check (review_sample_pct between 0 and 100);

-- ---------------------------------------------------------------------------
-- Disputes: an agent challenges one criterion of their final score.
-- ---------------------------------------------------------------------------
create type public.dispute_status as enum ('open', 'upheld', 'rejected', 'withdrawn');

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid not null references public.calls (id) on delete cascade,
  evaluation_id uuid not null references public.evaluations (id) on delete cascade,
  criterion_key text not null check (char_length(criterion_key) between 1 and 64),
  raised_by uuid references auth.users (id) on delete set null,
  comment text not null check (char_length(comment) between 1 and 1000),
  status public.dispute_status not null default 'open',
  resolution text check (resolution is null or char_length(resolution) <= 1000),
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index disputes_one_open
  on public.disputes (evaluation_id, criterion_key) where status = 'open';
create index disputes_call_idx on public.disputes (call_id, created_at desc);
create index disputes_org_status_idx on public.disputes (org_id, status);

-- ---------------------------------------------------------------------------
-- Calibration: several reviewers score the same calls blind, then compare.
-- ---------------------------------------------------------------------------
create table public.calibration_sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  notes text check (notes is null or char_length(notes) <= 1000),
  status text not null default 'open' check (status in ('open', 'closed')),
  due_at date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index calibration_sessions_org_idx on public.calibration_sessions (org_id, created_at desc);

create table public.calibration_calls (
  session_id uuid not null references public.calibration_sessions (id) on delete cascade,
  call_id uuid not null references public.calls (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  position smallint not null default 0,
  primary key (session_id, call_id)
);

create table public.calibration_participants (
  session_id uuid not null references public.calibration_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  primary key (session_id, user_id)
);

alter table public.evaluations
  add column calibration_session_id uuid
    references public.calibration_sessions (id) on delete cascade;
create unique index evaluations_one_calibration
  on public.evaluations (calibration_session_id, call_id, evaluator_id)
  where kind = 'calibration';
alter table public.evaluations
  add constraint evaluations_calibration_session_check
  check ((kind = 'calibration') = (calibration_session_id is not null));

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.review_queue_items enable row level security;
alter table public.disputes enable row level security;
alter table public.calibration_sessions enable row level security;
alter table public.calibration_calls enable row level security;
alter table public.calibration_participants enable row level security;

-- Calibration scores are private to the reviewer who gave them; results are computed
-- server-side and shown only when the session allows it. Agents never see them.
drop policy evaluations_select on public.evaluations;
create policy evaluations_select on public.evaluations for select to authenticated
  using (
    (kind <> 'calibration' and exists (select 1 from public.calls c where c.id = call_id))
    or (kind = 'calibration' and evaluator_id = auth.uid())
  );

create policy review_queue_select on public.review_queue_items for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]));

-- Agents see disputes on their own calls (calls RLS limits them); reviewers see all.
create policy disputes_select on public.disputes for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id));

create policy calibration_sessions_select on public.calibration_sessions for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]));
create policy calibration_calls_select on public.calibration_calls for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]));
create policy calibration_participants_select on public.calibration_participants for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]));

revoke insert, update, delete on public.review_queue_items, public.disputes,
  public.calibration_sessions, public.calibration_calls, public.calibration_participants
  from authenticated, anon;
revoke all on public.review_queue_items, public.disputes, public.calibration_sessions,
  public.calibration_calls, public.calibration_participants from anon;
