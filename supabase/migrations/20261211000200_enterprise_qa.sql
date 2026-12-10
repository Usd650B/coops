-- Enterprise QA: departments and teams, scorecard targeting and effective dates, a dedicated
-- compliance engine (rules and per-call findings), richer call results, coaching actions,
-- configurable agent ranking, and the analytics functions behind the performance screens.
-- Transcripts stay server-only; findings expose times (to jump in the recording), not quotes.

-- ---------------------------------------------------------------------------
-- Departments and teams
-- ---------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (org_id, name),
  unique (org_id, id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid,
  name text not null check (char_length(name) between 1 and 80),
  leader_name text check (char_length(leader_name) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (org_id, name),
  unique (org_id, id),
  foreign key (org_id, department_id) references public.departments (org_id, id)
    on delete set null (department_id)
);
create index teams_department_idx on public.teams (department_id);

alter table public.agents add column team_id uuid;
alter table public.agents
  add constraint agents_team_fk foreign key (org_id, team_id)
  references public.teams (org_id, id) on delete set null (team_id);
create index agents_team_idx on public.agents (team_id);

alter table public.departments enable row level security;
alter table public.teams enable row level security;
create policy departments_select on public.departments for select to authenticated
  using (public.is_org_member(org_id));
create policy teams_select on public.teams for select to authenticated
  using (public.is_org_member(org_id));
revoke insert, update, delete on public.departments, public.teams from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Scorecards: which calls a scorecard applies to, and when a version takes effect
-- ---------------------------------------------------------------------------
alter table public.scorecards
  add column department_ids uuid[] not null default '{}',
  add column call_types text[] not null default '{}';

alter table public.scorecard_versions
  add column effective_from timestamptz not null default now();
update public.scorecard_versions set effective_from = created_at;

-- ---------------------------------------------------------------------------
-- Compliance engine
-- ---------------------------------------------------------------------------
create type public.compliance_category as enum (
  'verification', 'disclosure', 'accuracy', 'privacy', 'procedure', 'prohibited', 'escalation', 'other'
);
create type public.compliance_severity as enum ('critical', 'high', 'medium', 'low');
create type public.compliance_status as enum ('pass', 'fail', 'not_applicable', 'unclear');
create type public.finding_review as enum ('open', 'confirmed', 'disputed', 'dismissed');

create table public.compliance_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9_]{0,63}$'),
  title text not null check (char_length(title) between 2 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  category public.compliance_category not null default 'procedure',
  severity public.compliance_severity not null default 'high',
  recommended_action text not null default '' check (char_length(recommended_action) <= 500),
  -- When true, failing this rule fails the call. The QA score itself never changes.
  fails_call boolean not null default false,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, key)
);
create index compliance_rules_org_idx on public.compliance_rules (org_id, active);

create table public.compliance_findings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  call_id uuid not null references public.calls(id) on delete cascade,
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  rule_id uuid references public.compliance_rules(id) on delete set null,
  -- A snapshot of the rule as it was checked, so history survives edits and deletions.
  rule_key text not null,
  rule_title text not null,
  category public.compliance_category not null,
  severity public.compliance_severity not null,
  fails_call boolean not null default false,
  recommended_action text not null default '',
  status public.compliance_status not null,
  reasoning text not null default '',
  evidence text,
  start_ms integer,
  end_ms integer,
  confidence numeric(4, 3),
  -- Set for failed or unclear findings: a person confirms or disputes them.
  review_status public.finding_review,
  review_note text check (char_length(review_note) <= 2000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (evaluation_id, rule_key)
);
create index compliance_findings_org_idx on public.compliance_findings (org_id, status, created_at desc);
create index compliance_findings_call_idx on public.compliance_findings (call_id);
create index compliance_findings_review_idx on public.compliance_findings (org_id, review_status)
  where review_status = 'open';

alter table public.compliance_rules enable row level security;
alter table public.compliance_findings enable row level security;
create policy compliance_rules_select on public.compliance_rules for select to authenticated
  using (public.is_org_member(org_id));
create policy compliance_findings_select on public.compliance_findings for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id));
revoke insert, update, delete on public.compliance_rules, public.compliance_findings
  from authenticated, anon;
-- Like criterion evidence, the quoted words stay on the server.
revoke select on public.compliance_findings from authenticated, anon;
grant select (
  id, org_id, call_id, evaluation_id, rule_id, rule_key, rule_title, category, severity,
  fails_call, recommended_action, status, reasoning, start_ms, end_ms, confidence,
  review_status, review_note, reviewed_by, reviewed_at, created_at
) on public.compliance_findings to authenticated;

-- ---------------------------------------------------------------------------
-- Richer call results
-- ---------------------------------------------------------------------------
alter table public.evaluations
  -- The score the agent earned before any critical-failure rule was applied.
  add column earned_pct numeric(5, 2),
  -- The scorecard's critical-failure rule when one fired: 'zero_score' or 'fail_call'.
  add column critical_rule text check (critical_rule in ('zero_score', 'fail_call')),
  add column compliance_failed boolean not null default false,
  add column resolution text
    check (resolution in ('resolved', 'partially_resolved', 'unresolved', 'unclear')),
  add column coaching_tips text[] not null default '{}';

-- The performance area of the scorecard section a criterion belongs to (communication,
-- resolution, ...), so agent metrics can be computed from the organization's own scorecard.
alter table public.criterion_scores add column area text;
-- Times are not words: users may jump to the moment a finding refers to.
grant select (area, start_ms, end_ms) on public.criterion_scores to authenticated;

-- ---------------------------------------------------------------------------
-- Coaching actions
-- ---------------------------------------------------------------------------
create type public.coaching_action_status as enum ('open', 'done', 'cancelled');

create table public.coaching_actions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  session_id uuid references public.coaching_sessions(id) on delete set null,
  criterion_key text,
  title text not null check (char_length(title) between 2 and 200),
  due_on date,
  status public.coaching_action_status not null default 'open',
  feedback text check (char_length(feedback) <= 2000),
  assigned_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coaching_actions_agent_idx on public.coaching_actions (org_id, agent_id, status);

alter table public.coaching_actions enable row level security;
create policy coaching_actions_select on public.coaching_actions for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    or agent_id = public.my_agent_id(org_id)
  );
revoke insert, update, delete on public.coaching_actions from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Ranking methodology (weights and minimum sample), per organization
-- ---------------------------------------------------------------------------
alter table public.organizations add column ranking_settings jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Analytics
-- ---------------------------------------------------------------------------

-- Per-agent metrics for a period from final evaluations. Calls without an agent come back as
-- one row with a null agent_id. Optional department and team filters.
create or replace function public.agent_performance(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null
) returns table (
  agent_id uuid,
  calls bigint,
  avg_pct numeric,
  pass_rate numeric,
  critical_calls bigint,
  compliance_rate numeric,
  communication_pct numeric,
  resolution_pct numeric,
  resolved_rate numeric,
  sentiment_rate numeric,
  sentiment_calls bigint,
  reviewed bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select c.agent_id, c.customer_sentiment, c.reviewed_at, e.id as evaluation_id,
           e.score_pct, e.passed, (e.auto_failed or e.compliance_failed) as critical,
           e.resolution
    from public.calls c
    join public.evaluations e on e.id = c.final_evaluation_id
    left join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
      and (p_team is null or a.team_id = p_team)
      and (p_department is null or t.department_id = p_department)
  ),
  areas as (
    select b.agent_id, cs.area, sum(cs.score) as got, sum(cs.max_score) as most
    from base b
    join public.criterion_scores cs on cs.evaluation_id = b.evaluation_id
    where cs.area in ('communication', 'resolution') and cs.max_score > 0
    group by b.agent_id, cs.area
  )
  select b.agent_id,
         count(*),
         round(avg(b.score_pct), 1),
         round(100.0 * avg(case when b.passed then 1 else 0 end), 1),
         count(*) filter (where b.critical),
         round(100.0 * avg(case when b.critical then 0 else 1 end), 1),
         (select round(100.0 * a.got / nullif(a.most, 0), 1) from areas a
           where a.agent_id is not distinct from b.agent_id and a.area = 'communication'),
         (select round(100.0 * a.got / nullif(a.most, 0), 1) from areas a
           where a.agent_id is not distinct from b.agent_id and a.area = 'resolution'),
         round(100.0 * avg(case b.resolution when 'resolved' then 1 when 'partially_resolved' then 0.5
                                              when 'unresolved' then 0 end), 1),
         round(100.0 * avg(case b.customer_sentiment when 'positive' then 1 when 'neutral' then 0.5
                                                      when 'negative' then 0 end), 1),
         count(b.customer_sentiment),
         count(b.reviewed_at)
  from base b
  group by b.agent_id;
$$;

-- Average score and compliance rate per day, week or month.
create or replace function public.quality_trend(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text,
  p_department uuid default null,
  p_team uuid default null,
  p_agent uuid default null
) returns table (bucket date, calls bigint, avg_pct numeric, compliance_rate numeric)
language sql stable security invoker set search_path = '' as $$
  select date_trunc(case when p_bucket in ('day', 'week', 'month') then p_bucket else 'day' end,
                    c.call_at at time zone 'Africa/Nairobi')::date,
         count(*),
         round(avg(e.score_pct), 1),
         round(100.0 * avg(case when e.auto_failed or e.compliance_failed then 0 else 1 end), 1)
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  left join public.agents a on a.id = c.agent_id
  left join public.teams t on t.id = a.team_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
    and (p_team is null or a.team_id = p_team)
    and (p_department is null or t.department_id = p_department)
  group by 1
  order by 1;
$$;

-- How often each scorecard criterion was met, with its performance area.
create or replace function public.criteria_breakdown(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null,
  p_agent uuid default null
) returns table (
  criterion_key text,
  area text,
  applicable bigint,
  met bigint,
  partial bigint,
  not_met bigint,
  points_pct numeric
)
language sql stable security invoker set search_path = '' as $$
  select cs.criterion_key,
         max(cs.area),
         count(*) filter (where cs.verdict <> 'not_applicable'),
         count(*) filter (where cs.verdict = 'met'),
         count(*) filter (where cs.verdict = 'partial'),
         count(*) filter (where cs.verdict = 'not_met'),
         round(100.0 * sum(cs.score) / nullif(sum(cs.max_score), 0), 1)
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  join public.criterion_scores cs on cs.evaluation_id = e.id
  left join public.agents a on a.id = c.agent_id
  left join public.teams t on t.id = a.team_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
    and (p_team is null or a.team_id = p_team)
    and (p_department is null or t.department_id = p_department)
  group by cs.criterion_key;
$$;

-- Compliance results per rule for a period (final evaluations only).
create or replace function public.compliance_summary(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null,
  p_agent uuid default null
) returns table (
  rule_key text,
  rule_title text,
  severity public.compliance_severity,
  checked bigint,
  failed bigint,
  unclear bigint,
  confirmed bigint,
  disputed bigint
)
language sql stable security invoker set search_path = '' as $$
  select f.rule_key,
         max(f.rule_title),
         max(f.severity),
         count(*) filter (where f.status <> 'not_applicable'),
         count(*) filter (where f.status = 'fail'),
         count(*) filter (where f.status = 'unclear'),
         count(*) filter (where f.review_status = 'confirmed'),
         count(*) filter (where f.review_status = 'disputed')
  from public.calls c
  join public.compliance_findings f on f.evaluation_id = c.final_evaluation_id
  left join public.agents a on a.id = c.agent_id
  left join public.teams t on t.id = a.team_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
    and (p_team is null or a.team_id = p_team)
    and (p_department is null or t.department_id = p_department)
  group by f.rule_key;
$$;

revoke all on function
  public.agent_performance(uuid, timestamptz, timestamptz, uuid, uuid),
  public.quality_trend(uuid, timestamptz, timestamptz, text, uuid, uuid, uuid),
  public.criteria_breakdown(uuid, timestamptz, timestamptz, uuid, uuid, uuid),
  public.compliance_summary(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  from public, anon;
grant execute on function
  public.agent_performance(uuid, timestamptz, timestamptz, uuid, uuid),
  public.quality_trend(uuid, timestamptz, timestamptz, text, uuid, uuid, uuid),
  public.criteria_breakdown(uuid, timestamptz, timestamptz, uuid, uuid, uuid),
  public.compliance_summary(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  to authenticated, service_role;
