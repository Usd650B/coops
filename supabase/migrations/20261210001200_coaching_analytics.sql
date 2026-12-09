-- Phase 6: coaching, analytics and insights.
-- Coaching rows are read through RLS (coaches see their organization's, agents only their own
-- and only what is shared with them); every write goes through the service role after an app
-- permission check. Analytics functions run as the caller (security invoker), so RLS limits
-- them exactly like the pages: an agent's numbers only ever cover their own calls.

-- ---------------------------------------------------------------------------
-- Calls: when the call happened (for reporting), why the customer called, how they felt.
-- ---------------------------------------------------------------------------
alter table public.calls
  add column call_at timestamptz generated always as (coalesce(occurred_at, created_at)) stored,
  add column contact_reason text
    check (contact_reason is null or char_length(contact_reason) between 1 and 80),
  add column customer_sentiment text
    check (customer_sentiment is null or customer_sentiment in ('positive', 'neutral', 'negative'));

create index calls_org_scored_at_idx on public.calls (org_id, call_at)
  where final_evaluation_id is not null;
create index calls_org_reason_idx on public.calls (org_id, lower(contact_reason))
  where contact_reason is not null;

-- ---------------------------------------------------------------------------
-- Coaching
-- ---------------------------------------------------------------------------
create type public.coaching_status as enum ('planned', 'completed', 'cancelled');

create table public.coaching_sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  coach_id uuid references auth.users (id) on delete set null,
  status public.coaching_status not null default 'planned',
  scheduled_for date,
  focus_keys text[] not null default '{}' check (cardinality(focus_keys) <= 10),
  call_ids uuid[] not null default '{}' check (cardinality(call_ids) <= 10),
  -- Shared with the agent: what the session covers, and what was agreed.
  agenda text check (agenda is null or char_length(agenda) <= 2000),
  outcome text check (outcome is null or char_length(outcome) <= 2000),
  completed_at timestamptz,
  acknowledged_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coaching_sessions_org_idx on public.coaching_sessions (org_id, status, scheduled_for);
create index coaching_sessions_agent_idx on public.coaching_sessions (agent_id, created_at desc);
create index coaching_sessions_coach_idx on public.coaching_sessions (coach_id);
create trigger coaching_sessions_updated_at before update on public.coaching_sessions
  for each row execute function public.set_updated_at();

create table public.coaching_focus_areas (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  criterion_key text not null check (char_length(criterion_key) between 1 and 64),
  label text not null check (char_length(label) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'achieved', 'dropped')),
  -- Share of calls meeting the criterion the agent should reach, and where they started.
  target_pct smallint not null default 80 check (target_pct between 1 and 100),
  baseline_pct numeric(5, 2),
  session_id uuid references public.coaching_sessions (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index coaching_focus_one_active
  on public.coaching_focus_areas (agent_id, criterion_key) where status = 'active';
create index coaching_focus_org_idx on public.coaching_focus_areas (org_id, status);
create index coaching_focus_session_idx on public.coaching_focus_areas (session_id);

create table public.coaching_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  call_id uuid references public.calls (id) on delete set null,
  session_id uuid references public.coaching_sessions (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  -- Private notes (false) are for coaches only.
  shared_with_agent boolean not null default true,
  created_at timestamptz not null default now()
);
create index coaching_notes_agent_idx on public.coaching_notes (agent_id, created_at desc);
create index coaching_notes_call_idx on public.coaching_notes (call_id);
create index coaching_notes_session_idx on public.coaching_notes (session_id);

alter table public.coaching_sessions enable row level security;
alter table public.coaching_focus_areas enable row level security;
alter table public.coaching_notes enable row level security;

create policy coaching_sessions_select on public.coaching_sessions for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    or agent_id = public.my_agent_id(org_id)
  );
create policy coaching_focus_select on public.coaching_focus_areas for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    or agent_id = public.my_agent_id(org_id)
  );
create policy coaching_notes_select on public.coaching_notes for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    or (shared_with_agent and agent_id = public.my_agent_id(org_id))
  );

revoke insert, update, delete on public.coaching_sessions, public.coaching_focus_areas,
  public.coaching_notes from authenticated, anon;
revoke all on public.coaching_sessions, public.coaching_focus_areas, public.coaching_notes from anon;

-- ---------------------------------------------------------------------------
-- Analytics over each call's final score (security invoker: RLS applies).
-- Periods are [p_from, p_to). Day/week buckets use the organization's local time.
-- ---------------------------------------------------------------------------
create or replace function public.analytics_summary(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agent uuid default null
) returns table (
  calls bigint, avg_pct numeric, pass_rate numeric, critical_misses bigint, reviewed bigint
)
language sql stable security invoker set search_path = '' as $$
  select count(*),
         round(avg(e.score_pct), 1),
         round(100.0 * avg(case when e.passed then 1 else 0 end), 1),
         count(*) filter (where e.auto_failed),
         count(*) filter (where e.kind = 'human')
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent);
$$;

create or replace function public.analytics_trend(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_bucket text, p_agent uuid default null
) returns table (bucket date, calls bigint, avg_pct numeric, pass_rate numeric)
language sql stable security invoker set search_path = '' as $$
  select date_trunc(case when p_bucket = 'week' then 'week' else 'day' end,
                    (c.call_at at time zone 'UTC') + public.org_utc_offset(p_org))::date,
         count(*),
         round(avg(e.score_pct), 1),
         round(100.0 * avg(case when e.passed then 1 else 0 end), 1)
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
  group by 1 order by 1;
$$;

create or replace function public.analytics_agents(
  p_org uuid, p_from timestamptz, p_to timestamptz
) returns table (
  agent_id uuid, calls bigint, avg_pct numeric, pass_rate numeric, critical_misses bigint
)
language sql stable security invoker set search_path = '' as $$
  select c.agent_id,
         count(*),
         round(avg(e.score_pct), 1),
         round(100.0 * avg(case when e.passed then 1 else 0 end), 1),
         count(*) filter (where e.auto_failed)
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
  group by c.agent_id;
$$;

create or replace function public.analytics_criteria(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agent uuid default null
) returns table (
  criterion_key text, applicable bigint, met bigint, partial bigint, not_met bigint,
  points_pct numeric
)
language sql stable security invoker set search_path = '' as $$
  select s.criterion_key,
         count(*) filter (where s.verdict <> 'not_applicable'),
         count(*) filter (where s.verdict = 'met'),
         count(*) filter (where s.verdict = 'partial'),
         count(*) filter (where s.verdict = 'not_met'),
         round(100.0 * sum(s.score) / nullif(sum(s.max_score), 0), 1)
  from public.calls c
  join public.criterion_scores s on s.evaluation_id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
  group by s.criterion_key;
$$;

-- Per agent and criterion, for coaching (weakest criterion, focus-area progress).
create or replace function public.analytics_agent_criteria(
  p_org uuid, p_from timestamptz, p_to timestamptz
) returns table (agent_id uuid, criterion_key text, applicable bigint, met bigint)
language sql stable security invoker set search_path = '' as $$
  select c.agent_id, s.criterion_key,
         count(*) filter (where s.verdict <> 'not_applicable'),
         count(*) filter (where s.verdict = 'met')
  from public.calls c
  join public.criterion_scores s on s.evaluation_id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and c.agent_id is not null
  group by c.agent_id, s.criterion_key;
$$;

-- Why customers call: grouped case-insensitively, labelled with the most used spelling.
create or replace function public.analytics_topics(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agent uuid default null
) returns table (
  label text, calls bigint, avg_pct numeric, negative bigint, positive bigint
)
language sql stable security invoker set search_path = '' as $$
  select mode() within group (order by c.contact_reason),
         count(*),
         round(avg(e.score_pct), 1),
         count(*) filter (where c.customer_sentiment = 'negative'),
         count(*) filter (where c.customer_sentiment = 'positive')
  from public.calls c
  left join public.evaluations e on e.id = c.final_evaluation_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and c.contact_reason is not null
    and (p_agent is null or c.agent_id = p_agent)
  group by lower(c.contact_reason);
$$;

revoke all on function public.analytics_summary(uuid, timestamptz, timestamptz, uuid),
  public.analytics_trend(uuid, timestamptz, timestamptz, text, uuid),
  public.analytics_agents(uuid, timestamptz, timestamptz),
  public.analytics_criteria(uuid, timestamptz, timestamptz, uuid),
  public.analytics_agent_criteria(uuid, timestamptz, timestamptz),
  public.analytics_topics(uuid, timestamptz, timestamptz, uuid)
  from public, anon;
grant execute on function public.analytics_summary(uuid, timestamptz, timestamptz, uuid),
  public.analytics_trend(uuid, timestamptz, timestamptz, text, uuid),
  public.analytics_agents(uuid, timestamptz, timestamptz),
  public.analytics_criteria(uuid, timestamptz, timestamptz, uuid),
  public.analytics_agent_criteria(uuid, timestamptz, timestamptz),
  public.analytics_topics(uuid, timestamptz, timestamptz, uuid)
  to authenticated, service_role;
