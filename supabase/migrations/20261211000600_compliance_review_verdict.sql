-- A reviewer's verdict on a compliance finding, kept next to the AI's result.
--
-- The AI's status (pass, fail, not applicable, unclear) never changes. When a reviewer decides
-- otherwise (a failure that wasn't one, an unclear result they could settle, a rule that didn't
-- apply), reviewed_status holds their verdict, and every report counts the verdict:
-- coalesce(reviewed_status, status). review_status keeps the workflow: open, confirmed (the
-- reviewer agreed or settled an unclear result), disputed (they reversed a pass or a fail) or
-- dismissed (the rule didn't apply).

alter table public.compliance_findings add column reviewed_status public.compliance_status;
grant select (reviewed_status) on public.compliance_findings to authenticated;

-- Findings reviewed before this column existed: a disputed failure was no breach, a dismissed
-- one didn't apply.
update public.compliance_findings set reviewed_status = 'pass'
  where review_status = 'disputed' and status = 'fail';
update public.compliance_findings set reviewed_status = 'not_applicable'
  where review_status = 'dismissed' and status <> 'not_applicable';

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
           e.resolution,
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
         round(100.0 * avg(case when b.breached then 0 else 1 end) filter (where b.checked), 1),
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

-- Average score and compliance rate per day, week or month, in the organization's local time.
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
  with tz as (select public.org_utc_offset(p_org) as off),
  base as (
    select (c.call_at at time zone 'UTC') + (select off from tz) as local_at,
           e.score_pct,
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
  select date_trunc(case when p_bucket in ('day', 'week', 'month') then p_bucket else 'day' end,
                    b.local_at)::date,
         count(*),
         round(avg(b.score_pct), 1),
         round(100.0 * avg(case when b.breached then 0 else 1 end) filter (where b.checked), 1)
  from base b
  group by 1
  order by 1;
$$;

-- Each rule's results in the period, on the calls' final evaluations.
drop function if exists public.compliance_summary(uuid, timestamptz, timestamptz, uuid, uuid, uuid);
create function public.compliance_summary(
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
  passed bigint,
  failed bigint,
  unclear bigint,
  overruled bigint,
  open_reviews bigint
)
language sql stable security invoker set search_path = '' as $$
  select f.rule_key,
         (array_agg(f.rule_title order by f.created_at desc))[1],
         (array_agg(f.severity order by f.created_at desc))[1],
         count(*) filter (where coalesce(f.reviewed_status, f.status) <> 'not_applicable'),
         count(*) filter (where coalesce(f.reviewed_status, f.status) = 'pass'),
         count(*) filter (where coalesce(f.reviewed_status, f.status) = 'fail'),
         count(*) filter (where coalesce(f.reviewed_status, f.status) = 'unclear'),
         count(*) filter (where f.reviewed_status is not null),
         count(*) filter (where f.review_status = 'open')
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

-- One row of compliance totals for the period.
create or replace function public.compliance_overview(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null,
  p_agent uuid default null
) returns table (
  audited_calls bigint,
  checked_calls bigint,
  breached_calls bigint,
  checks bigint,
  failed_checks bigint,
  unclear_checks bigint,
  open_reviews bigint,
  critical_calls bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select e.id, (e.auto_failed or e.compliance_failed) as critical
    from public.calls c
    join public.evaluations e on e.id = c.final_evaluation_id
    left join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
      and (p_agent is null or c.agent_id = p_agent)
      and (p_team is null or a.team_id = p_team)
      and (p_department is null or t.department_id = p_department)
  ),
  per_call as (
    select b.id, b.critical,
           count(f.id) filter (where coalesce(f.reviewed_status, f.status) in ('pass', 'fail'))
             as checks,
           count(f.id) filter (where coalesce(f.reviewed_status, f.status) = 'fail') as fails,
           count(f.id) filter (where coalesce(f.reviewed_status, f.status) = 'unclear') as unclear,
           count(f.id) filter (where f.review_status = 'open') as open_reviews
    from base b
    left join public.compliance_findings f on f.evaluation_id = b.id
    group by b.id, b.critical
  )
  select count(*),
         count(*) filter (where p.checks > 0),
         count(*) filter (where p.fails > 0),
         coalesce(sum(p.checks), 0)::bigint,
         coalesce(sum(p.fails), 0)::bigint,
         coalesce(sum(p.unclear), 0)::bigint,
         coalesce(sum(p.open_reviews), 0)::bigint,
         count(*) filter (where p.critical)
  from per_call p;
$$;

revoke all on function
  public.compliance_summary(uuid, timestamptz, timestamptz, uuid, uuid, uuid),
  public.compliance_overview(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  from public, anon;
grant execute on function
  public.compliance_summary(uuid, timestamptz, timestamptz, uuid, uuid, uuid),
  public.compliance_overview(uuid, timestamptz, timestamptz, uuid, uuid, uuid)
  to authenticated, service_role;

drop function if exists public.compliance_findings_page(uuid, timestamptz, timestamptz, text, text, int, int);
create function public.compliance_findings_page(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_view text default 'review',
  p_rule text default null,
  p_limit int default 25,
  p_offset int default 0
) returns table (
  id uuid,
  call_id uuid,
  rule_key text,
  rule_title text,
  category public.compliance_category,
  severity public.compliance_severity,
  fails_call boolean,
  status public.compliance_status,
  reasoning text,
  start_ms int,
  confidence numeric,
  review_status public.finding_review,
  reviewed_status public.compliance_status,
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  call_at timestamptz,
  agent_id uuid,
  agent_name text,
  total bigint
)
language sql stable security invoker set search_path = '' as $$
  select f.id, f.call_id, f.rule_key, f.rule_title, f.category, f.severity, f.fails_call,
         f.status, f.reasoning, f.start_ms, f.confidence, f.review_status, f.reviewed_status,
         f.review_note,
         f.reviewed_by, f.reviewed_at, c.call_at, c.agent_id, a.display_name,
         count(*) over ()
  from public.calls c
  join public.compliance_findings f on f.evaluation_id = c.final_evaluation_id
  left join public.agents a on a.id = c.agent_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_rule is null or f.rule_key = p_rule)
    and case p_view
          when 'review' then f.review_status = 'open'
          when 'failed' then coalesce(f.reviewed_status, f.status) = 'fail'
          when 'unclear' then coalesce(f.reviewed_status, f.status) = 'unclear'
          when 'reviewed' then f.review_status in ('confirmed', 'disputed', 'dismissed')
          else coalesce(f.reviewed_status, f.status) <> 'not_applicable'
        end
  order by f.severity, c.call_at desc, f.rule_key
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

revoke all on function
  public.compliance_findings_page(uuid, timestamptz, timestamptz, text, text, int, int)
  from public, anon;
grant execute on function
  public.compliance_findings_page(uuid, timestamptz, timestamptz, text, text, int, int)
  to authenticated, service_role;
