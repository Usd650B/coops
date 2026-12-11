-- Agent performance, agent profiles and the leaderboard.
--
-- These functions return sums, and count compliance the same way as the Compliance and Teams
-- pages: among calls where a rule was checked, the share with no standing breach (a reviewer's
-- verdict replaces the AI's). Rates and the ranking are worked out in src/lib/performance,
-- where they are tested.
--
-- They replace agent_performance, quality_trend and criteria_breakdown from
-- 20261211000200_enterprise_qa, which nothing calls: those return ready-made rates and count
-- compliance as "calls without a critical failure". They are left in place for now and can be
-- dropped once no deployment uses them.

-- Per-agent sums for a period, over each call's final score. Calls without an agent are left
-- out. Filters: the agent's department and team (calls count toward the agent's current team),
-- the team leader, the scorecard the call was scored on, and one agent.
create or replace function public.agent_results(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null,
  p_leader text default null,
  p_scorecard uuid default null,
  p_agent uuid default null
) returns table (
  agent_id uuid,
  calls bigint,
  score_sum numeric,
  passed_calls bigint,
  checked_calls bigint,
  breached_calls bigint,
  critical_calls bigint,
  communication_points numeric,
  communication_max numeric,
  resolution_points numeric,
  resolution_max numeric,
  sentiment_points numeric,
  sentiment_calls bigint,
  reviewed_calls bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select c.agent_id, e.id as evaluation_id, e.score_pct, e.passed, e.kind,
           (e.auto_failed or e.compliance_failed) as critical,
           c.customer_sentiment,
           exists (select 1 from public.compliance_findings f
                    where f.evaluation_id = e.id
                      and coalesce(f.reviewed_status, f.status) in ('pass', 'fail')) as checked,
           exists (select 1 from public.compliance_findings f
                    where f.evaluation_id = e.id
                      and coalesce(f.reviewed_status, f.status) = 'fail') as breached
    from public.calls c
    join public.evaluations e on e.id = c.final_evaluation_id
    join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
      and (p_agent is null or c.agent_id = p_agent)
      and (p_team is null or a.team_id = p_team)
      and (p_department is null or t.department_id = p_department)
      and (p_leader is null or t.leader_name = p_leader)
      and (p_scorecard is null or exists (
            select 1 from public.scorecard_versions v
             where v.id = e.scorecard_version_id and v.scorecard_id = p_scorecard))
  ),
  areas as (
    select b.agent_id,
           sum(s.score) filter (where s.area = 'communication') as communication_points,
           sum(s.max_score) filter (where s.area = 'communication') as communication_max,
           sum(s.score) filter (where s.area = 'resolution') as resolution_points,
           sum(s.max_score) filter (where s.area = 'resolution') as resolution_max
    from base b
    join public.criterion_scores s on s.evaluation_id = b.evaluation_id
    where s.area in ('communication', 'resolution')
      and s.verdict <> 'not_applicable' and s.max_score > 0
    group by b.agent_id
  ),
  totals as (
    select b.agent_id,
           count(*) as calls,
           coalesce(sum(b.score_pct), 0) as score_sum,
           count(*) filter (where b.passed) as passed_calls,
           count(*) filter (where b.checked) as checked_calls,
           count(*) filter (where b.breached) as breached_calls,
           count(*) filter (where b.critical) as critical_calls,
           coalesce(sum(case b.customer_sentiment
                           when 'positive' then 1
                           when 'neutral' then 0.5
                           when 'negative' then 0
                         end), 0) as sentiment_points,
           count(b.customer_sentiment) as sentiment_calls,
           count(*) filter (where b.kind = 'human') as reviewed_calls
    from base b
    group by b.agent_id
  )
  select t.agent_id, t.calls, t.score_sum, t.passed_calls, t.checked_calls, t.breached_calls,
         t.critical_calls,
         coalesce(a.communication_points, 0), coalesce(a.communication_max, 0),
         coalesce(a.resolution_points, 0), coalesce(a.resolution_max, 0),
         t.sentiment_points, t.sentiment_calls, t.reviewed_calls
  from totals t
  left join areas a on a.agent_id = t.agent_id;
$$;

-- Score and compliance sums per day, week or month of the organization's local time.
create or replace function public.score_trend(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text,
  p_department uuid default null,
  p_team uuid default null,
  p_agent uuid default null
) returns table (
  bucket date,
  calls bigint,
  score_sum numeric,
  checked_calls bigint,
  breached_calls bigint,
  critical_calls bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select date_trunc(case when p_bucket in ('day', 'week', 'month') then p_bucket else 'day' end,
                      (c.call_at at time zone 'UTC') + public.org_utc_offset(p_org))::date as bucket,
           e.score_pct,
           (e.auto_failed or e.compliance_failed) as critical,
           exists (select 1 from public.compliance_findings f
                    where f.evaluation_id = e.id
                      and coalesce(f.reviewed_status, f.status) in ('pass', 'fail')) as checked,
           exists (select 1 from public.compliance_findings f
                    where f.evaluation_id = e.id
                      and coalesce(f.reviewed_status, f.status) = 'fail') as breached
    from public.calls c
    join public.evaluations e on e.id = c.final_evaluation_id
    left join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
      and (p_agent is null or c.agent_id = p_agent)
      and (p_team is null or a.team_id = p_team)
      and (p_department is null or t.department_id = p_department)
  )
  select b.bucket,
         count(*),
         coalesce(sum(b.score_pct), 0),
         count(*) filter (where b.checked),
         count(*) filter (where b.breached),
         count(*) filter (where b.critical)
  from base b
  group by b.bucket
  order by b.bucket;
$$;

-- How each scorecard criterion went, with its performance area and the points behind it.
create or replace function public.criterion_results(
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
  points numeric,
  max_points numeric
)
language sql stable security invoker set search_path = '' as $$
  select s.criterion_key,
         max(s.area),
         count(*) filter (where s.verdict <> 'not_applicable'),
         count(*) filter (where s.verdict = 'met'),
         count(*) filter (where s.verdict = 'partial'),
         count(*) filter (where s.verdict = 'not_met'),
         coalesce(sum(s.score) filter (where s.verdict <> 'not_applicable'), 0),
         coalesce(sum(s.max_score) filter (where s.verdict <> 'not_applicable'), 0)
  from public.calls c
  join public.evaluations e on e.id = c.final_evaluation_id
  join public.criterion_scores s on s.evaluation_id = e.id
  left join public.agents a on a.id = c.agent_id
  left join public.teams t on t.id = a.team_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_agent is null or c.agent_id = p_agent)
    and (p_team is null or a.team_id = p_team)
    and (p_department is null or t.department_id = p_department)
  group by s.criterion_key;
$$;

revoke all on function
  public.agent_results(uuid, timestamptz, timestamptz, uuid, uuid, text, uuid, uuid),
  public.score_trend(uuid, timestamptz, timestamptz, text, uuid, uuid, uuid),
  public.criterion_results(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  from public, anon;
grant execute on function
  public.agent_results(uuid, timestamptz, timestamptz, uuid, uuid, text, uuid, uuid),
  public.score_trend(uuid, timestamptz, timestamptz, text, uuid, uuid, uuid),
  public.criterion_results(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  to authenticated, service_role;
