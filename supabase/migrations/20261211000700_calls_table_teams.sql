-- The All calls table (filters, sorting, paging), saved filters, and results per team.

-- ---------------------------------------------------------------------------
-- Saved filters: a person's own named views of a list page
-- ---------------------------------------------------------------------------
create table public.saved_filters (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  page text not null check (page in ('calls')),
  name text not null check (char_length(name) between 1 and 60),
  query text not null check (char_length(query) <= 1000),
  created_at timestamptz not null default now(),
  unique (org_id, user_id, page, name)
);
create index saved_filters_user_idx on public.saved_filters (user_id, org_id, page);

alter table public.saved_filters enable row level security;
create policy saved_filters_select on public.saved_filters for select to authenticated
  using (user_id = (select auth.uid()) and public.is_org_member(org_id));
create policy saved_filters_insert on public.saved_filters for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_org_member(org_id));
create policy saved_filters_delete on public.saved_filters for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.saved_filters from anon;
revoke update on public.saved_filters from authenticated;

-- ---------------------------------------------------------------------------
-- One page of the All calls table
-- ---------------------------------------------------------------------------
-- p_list: 'audited' (scored or needing review) or 'waiting' (everything else).
-- p_status, audited list: passed, failed, critical, reviewed, needs_review;
--           waiting list: preparing, ready, scoring, error, not_audited.
-- p_compliance (audited list): breach, review, passed, unchecked. A call's compliance is a
-- breach when a rule failed (after any review), else waiting for review when a result is
-- open, else passed when a rule was checked, else unchecked.
-- p_language: a base language code such as sw or en; en also matches en_us and en-GB.
-- p_sort: date, duration, score or agent. The department is the agent's current team's.
-- Row-level security applies (security invoker): an agent sees only their own calls.
create or replace function public.calls_page(
  p_org uuid,
  p_list text default 'audited',
  p_q text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_agent uuid default null,
  p_department uuid default null,
  p_status text default null,
  p_language text default null,
  p_compliance text default null,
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

revoke all on function public.calls_page(uuid, text, text, timestamptz, timestamptz, uuid, uuid,
  text, text, text, text, boolean, int, int) from public, anon;
grant execute on function public.calls_page(uuid, text, text, timestamptz, timestamptz, uuid, uuid,
  text, text, text, text, boolean, int, int) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Results per team in a period (calls count toward the agent's current team)
-- ---------------------------------------------------------------------------
-- Sums rather than averages, so departments and the whole organization can be added up
-- exactly: average score = score_sum / calls; compliance rate = (checked - breached) / checked.
create or replace function public.team_performance(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz
) returns table (
  team_id uuid,
  agents bigint,
  calls bigint,
  score_sum numeric,
  passed_calls bigint,
  checked_calls bigint,
  breached_calls bigint,
  critical_calls bigint
)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select a.team_id, c.agent_id, e.score_pct, e.passed,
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
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
  )
  select b.team_id,
         count(distinct b.agent_id),
         count(*),
         coalesce(sum(b.score_pct), 0),
         count(*) filter (where b.passed),
         count(*) filter (where b.checked),
         count(*) filter (where b.breached),
         count(*) filter (where b.critical)
  from base b
  group by b.team_id;
$$;

revoke all on function public.team_performance(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.team_performance(uuid, timestamptz, timestamptz)
  to authenticated, service_role;
