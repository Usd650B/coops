-- The Quality Overview dashboard: a period's counts in one query, and the All calls table with
-- the dashboard's drill-downs (a team, a missed criterion, a failed compliance rule, resolution).

-- ---------------------------------------------------------------------------
-- One page of the All calls table, with drill-down filters
-- ---------------------------------------------------------------------------
-- Takes over from calls_page (left in place, unused, until it can be dropped): the same columns
-- and rules, plus
-- p_team: the agent's current team.
-- p_missed: a scorecard criterion key; audited calls where it was not met or only partly met.
-- p_rule: a compliance rule key; audited calls where the rule failed (after any review).
-- p_resolution: resolved, partial, unresolved, unclear, or not_resolved (unresolved or partial).
-- Row-level security applies (security invoker): an agent sees only their own calls.
create or replace function public.call_list(
  p_org uuid,
  p_list text default 'audited',
  p_q text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_agent uuid default null,
  p_department uuid default null,
  p_team uuid default null,
  p_status text default null,
  p_language text default null,
  p_compliance text default null,
  p_missed text default null,
  p_rule text default null,
  p_resolution text default null,
  p_sort text default 'date',
  p_desc boolean default true,
  p_limit int default 25,
  p_offset int default 0
) returns table (
  id uuid,
  short_id text,
  original_filename text,
  external_ref text,
  source public.call_source,
  status public.call_status,
  call_at timestamptz,
  duration_ms int,
  languages text[],
  agent_id uuid,
  agent_name text,
  department_name text,
  score_pct numeric,
  passed boolean,
  critical boolean,
  reviewed boolean,
  compliance text,
  total bigint
)
language sql stable security invoker set search_path = '' as $$
  with args as (
    select nullif(btrim(p_q), '') as q,
           '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_')
             || '%' as pat,
           lower(replace(btrim(coalesce(p_q, '')), '-', '')) as hex
  ),
  base as (
    select c.id, c.original_filename, c.external_ref, c.source, c.status, c.call_at,
           c.duration_ms, c.languages, c.agent_id, a.display_name as agent_name,
           d.name as department_name, e.id as evaluation_id, e.score_pct, e.passed,
           (e.auto_failed or e.compliance_failed) as critical,
           coalesce(e.kind = 'human', false) as reviewed
    from public.calls c
    cross join args
    left join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    left join public.departments d on d.id = t.department_id
    left join public.evaluations e on e.id = c.final_evaluation_id
    where c.org_id = p_org
      and c.status <> 'uploading'
      and case when p_list = 'waiting' then c.status not in ('scored', 'needs_review')
               else c.status in ('scored', 'needs_review') end
      and (p_from is null or c.call_at >= p_from)
      and (p_to is null or c.call_at < p_to)
      and (p_agent is null or c.agent_id = p_agent)
      and (p_department is null or t.department_id = p_department)
      and (p_team is null or a.team_id = p_team)
      and (p_language is null
           or exists (select 1 from unnest(c.languages) l
                       where split_part(replace(lower(l), '-', '_'), '_', 1) = lower(p_language)))
      and (args.q is null
           or c.original_filename ilike args.pat
           or c.external_ref ilike args.pat
           or c.customer_ref ilike args.pat
           or a.display_name ilike args.pat
           or (args.hex ~ '^[0-9a-f]{4,32}$' and replace(c.id::text, '-', '') like args.hex || '%'))
      and (p_status is null or case p_status
            when 'passed' then coalesce(e.passed, false)
            when 'failed' then not coalesce(e.passed, true)
            when 'critical' then coalesce(e.auto_failed or e.compliance_failed, false)
            when 'reviewed' then coalesce(e.kind = 'human', false)
            when 'needs_review' then c.status = 'needs_review'
            when 'preparing' then c.status in ('queued', 'transcribing')
            when 'ready' then c.status = 'transcribed'
            when 'scoring' then c.status = 'grading'
            when 'error' then c.status = 'failed'
            when 'not_audited' then c.status = 'not_sampled'
            else true
          end)
      and (p_missed is null
           or exists (select 1 from public.criterion_scores s
                       where s.evaluation_id = e.id
                         and s.criterion_key = p_missed
                         and s.verdict in ('not_met', 'partial')))
      and (p_rule is null
           or exists (select 1 from public.compliance_findings f
                       where f.evaluation_id = e.id
                         and f.rule_key = p_rule
                         and coalesce(f.reviewed_status, f.status) = 'fail'))
      and (p_resolution is null or case p_resolution
            when 'resolved' then e.resolution = 'resolved'
            when 'partial' then e.resolution = 'partially_resolved'
            when 'unresolved' then e.resolution = 'unresolved'
            when 'not_resolved' then e.resolution in ('unresolved', 'partially_resolved')
            when 'unclear' then e.resolution = 'unclear'
            else true
          end)
  ),
  judged as (
    select b.*,
           case
             when b.evaluation_id is null then null
             when exists (select 1 from public.compliance_findings f
                           where f.evaluation_id = b.evaluation_id
                             and coalesce(f.reviewed_status, f.status) = 'fail') then 'breach'
             when exists (select 1 from public.compliance_findings f
                           where f.evaluation_id = b.evaluation_id
                             and f.review_status = 'open') then 'review'
             when exists (select 1 from public.compliance_findings f
                           where f.evaluation_id = b.evaluation_id
                             and coalesce(f.reviewed_status, f.status) = 'pass') then 'passed'
             else 'unchecked'
           end as compliance
    from base b
  ),
  ordered as (
    select j.*,
           count(*) over () as total,
           row_number() over (
             order by
               case when p_sort = 'score' and not p_desc then j.score_pct end asc nulls last,
               case when p_sort = 'score' and p_desc then j.score_pct end desc nulls last,
               case when p_sort = 'duration' and not p_desc then j.duration_ms end asc nulls last,
               case when p_sort = 'duration' and p_desc then j.duration_ms end desc nulls last,
               case when p_sort = 'agent' and not p_desc then lower(j.agent_name) end asc nulls last,
               case when p_sort = 'agent' and p_desc then lower(j.agent_name) end desc nulls last,
               case when not p_desc then j.call_at end asc,
               j.call_at desc,
               j.id
           ) as rn
    from judged j
    where p_compliance is null or j.compliance = p_compliance
  )
  select o.id, upper(left(replace(o.id::text, '-', ''), 8)), o.original_filename, o.external_ref,
         o.source, o.status, o.call_at, o.duration_ms, o.languages, o.agent_id, o.agent_name,
         o.department_name, o.score_pct, o.passed, o.critical, o.reviewed, o.compliance, o.total
  from ordered o
  where o.rn > greatest(p_offset, 0)
    and o.rn <= greatest(p_offset, 0) + least(greatest(p_limit, 1), 100)
  order by o.rn;
$$;

-- ---------------------------------------------------------------------------
-- A period's quality figures, counted the way the All calls table filters
-- ---------------------------------------------------------------------------
-- received: calls in the period (not still uploading); audited: of those, scored or needing
-- review (the Audited tab). The rest count audited calls only. checked and breached follow the
-- Compliance page: calls with a rule passed or failed, and calls with a failure that stands after
-- review. compliance_review, _passed and _unchecked split the other audited calls as the table's
-- Compliance column does. The department and team are the agent's current team's.
create or replace function public.quality_overview(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_department uuid default null,
  p_team uuid default null
) returns table (
  received bigint,
  audited bigint,
  scored bigint,
  score_sum numeric,
  critical bigint,
  checked bigint,
  breached bigint,
  compliance_review bigint,
  compliance_passed bigint,
  compliance_unchecked bigint,
  resolved bigint,
  partly_resolved bigint,
  unresolved bigint,
  resolution_unclear bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select c.status in ('scored', 'needs_review') as audited,
           e.id as evaluation_id, e.score_pct, e.resolution,
           coalesce(e.auto_failed or e.compliance_failed, false) as critical
    from public.calls c
    left join public.agents a on a.id = c.agent_id
    left join public.teams t on t.id = a.team_id
    left join public.evaluations e on e.id = c.final_evaluation_id
    where c.org_id = p_org
      and c.status <> 'uploading'
      and c.call_at >= p_from and c.call_at < p_to
      and (p_department is null or t.department_id = p_department)
      and (p_team is null or a.team_id = p_team)
  ),
  per_call as (
    select b.*,
           b.audited and b.evaluation_id is not null as judged,
           case when b.audited then exists (
             select 1 from public.compliance_findings f
              where f.evaluation_id = b.evaluation_id
                and coalesce(f.reviewed_status, f.status) = 'fail') else false end as fails,
           case when b.audited then exists (
             select 1 from public.compliance_findings f
              where f.evaluation_id = b.evaluation_id
                and coalesce(f.reviewed_status, f.status) = 'pass') else false end as passes,
           case when b.audited then exists (
             select 1 from public.compliance_findings f
              where f.evaluation_id = b.evaluation_id
                and f.review_status = 'open') else false end as open_review
    from base b
  )
  select count(*),
         count(*) filter (where p.audited),
         count(*) filter (where p.audited and p.score_pct is not null),
         coalesce(sum(p.score_pct) filter (where p.audited), 0),
         count(*) filter (where p.audited and p.critical),
         count(*) filter (where p.audited and (p.fails or p.passes)),
         count(*) filter (where p.audited and p.fails),
         count(*) filter (where p.judged and not p.fails and p.open_review),
         count(*) filter (where p.judged and not p.fails and not p.open_review and p.passes),
         count(*) filter (where p.judged and not p.fails and not p.open_review and not p.passes),
         count(*) filter (where p.audited and p.resolution = 'resolved'),
         count(*) filter (where p.audited and p.resolution = 'partially_resolved'),
         count(*) filter (where p.audited and p.resolution = 'unresolved'),
         count(*) filter (where p.audited and p.resolution = 'unclear')
  from per_call p;
$$;

revoke all on function
  public.call_list(uuid, text, text, timestamptz, timestamptz, uuid, uuid, uuid, text, text,
    text, text, text, text, text, boolean, int, int),
  public.quality_overview(uuid, timestamptz, timestamptz, uuid, uuid)
  from public, anon;
grant execute on function
  public.call_list(uuid, text, text, timestamptz, timestamptz, uuid, uuid, uuid, text, text,
    text, text, text, text, text, boolean, int, int),
  public.quality_overview(uuid, timestamptz, timestamptz, uuid, uuid)
  to authenticated, service_role;
