-- The AI Evaluations page: every AI evaluation of a call, with what happened to it since.
--
-- An AI evaluation is current while no later AI evaluation exists for its call; "audit again"
-- makes a new one and the older one is superseded (kept, never changed: evaluation versioning).
-- A current evaluation's state comes from the call's final evaluation:
--   approved      a reviewer's evaluation that changes no criterion of the AI's result;
--   adjusted      a reviewer's evaluation that changes at least one criterion;
--   disputed      not reviewed, with a dispute open on it;
--   needs_review  not reviewed, flagged by the AI as unsure;
--   ai            not reviewed: the AI's result stands.
-- Changes are counted against the AI's own result, so "approved" means the reviewers ended up
-- agreeing with the AI. Row-level security applies (security invoker).

create or replace function public.ai_evaluation_rows(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz
) returns table (
  evaluation_id uuid,
  call_id uuid,
  call_at timestamptz,
  original_filename text,
  external_ref text,
  customer_ref text,
  agent_id uuid,
  agent_name text,
  scorecard_id uuid,
  scorecard_name text,
  scorecard_version int,
  model text,
  evaluated_at timestamptz,
  ai_pct numeric,
  final_pct numeric,
  passed boolean,
  critical boolean,
  state text,
  changes int,
  unsure int,
  open_disputes int,
  reviewer_id uuid,
  reviewed_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  select e.id, c.id, c.call_at, c.original_filename, c.external_ref, c.customer_ref,
         c.agent_id, a.display_name, sv.scorecard_id, sc.name, sv.version,
         e.model, e.created_at, e.score_pct,
         coalesce(f.score_pct, e.score_pct),
         coalesce(f.passed, e.passed),
         coalesce(f.auto_failed or f.compliance_failed, e.auto_failed or e.compliance_failed),
         case
           when not cur.current then 'superseded'
           when f.id is not null then case when ch.n = 0 then 'approved' else 'adjusted' end
           when d.n > 0 then 'disputed'
           when e.needs_review then 'needs_review'
           else 'ai'
         end,
         ch.n, u.n, d.n, f.evaluator_id, f.created_at
  from public.evaluations e
  join public.calls c on c.id = e.call_id
  left join public.agents a on a.id = c.agent_id
  left join public.scorecard_versions sv on sv.id = e.scorecard_version_id
  left join public.scorecards sc on sc.id = sv.scorecard_id
  cross join lateral (
    select not exists (
      select 1 from public.evaluations later
      where later.call_id = e.call_id
        and later.kind = 'ai'
        and (later.created_at, later.id) > (e.created_at, e.id)
    ) as current
  ) cur
  -- The review that counts: the call's final evaluation, when a person made it.
  left join public.evaluations f
    on cur.current and f.id = c.final_evaluation_id and f.id <> e.id and f.kind <> 'ai'
  cross join lateral (
    select count(*)::int as n
    from public.criterion_scores h
    left join public.criterion_scores b
      on b.evaluation_id = e.id and b.criterion_key = h.criterion_key
    where h.evaluation_id = f.id
      and (b.id is null or b.verdict <> h.verdict or abs(b.score - h.score) > 0.000001)
  ) ch
  cross join lateral (
    select count(*)::int as n
    from public.criterion_scores s
    where s.evaluation_id = e.id and s.needs_review
  ) u
  cross join lateral (
    select count(*)::int as n
    from public.disputes x
    where x.status = 'open' and (x.evaluation_id = e.id or x.evaluation_id = f.id)
  ) d
  where e.org_id = p_org
    and e.kind = 'ai'
    and e.created_at >= p_from
    and e.created_at < p_to;
$$;

-- One page of AI evaluations, newest first unless sorted otherwise.
-- p_state: one of the states above, or reviewed (approved or adjusted), or current (not superseded).
-- p_result: passed, failed or critical, on the result that counts (the review's when there is one).
create or replace function public.evaluation_list(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_state text default null,
  p_result text default null,
  p_agent uuid default null,
  p_scorecard uuid default null,
  p_q text default null,
  p_sort text default 'date',
  p_desc boolean default true,
  p_limit int default 25,
  p_offset int default 0
) returns table (
  evaluation_id uuid,
  call_id uuid,
  short_id text,
  call_label text,
  call_at timestamptz,
  agent_id uuid,
  agent_name text,
  scorecard_name text,
  scorecard_version int,
  model text,
  evaluated_at timestamptz,
  ai_pct numeric,
  final_pct numeric,
  passed boolean,
  critical boolean,
  state text,
  changes int,
  unsure int,
  open_disputes int,
  reviewer_id uuid,
  reviewed_at timestamptz,
  total bigint
)
language sql stable security invoker set search_path = '' as $$
  with args as (
    select nullif(btrim(p_q), '') as q,
           '%' || replace(replace(replace(btrim(coalesce(p_q, '')), '\', '\\'), '%', '\%'), '_', '\_')
             || '%' as pat,
           lower(replace(btrim(coalesce(p_q, '')), '-', '')) as hex
  ),
  matched as (
    select r.*
    from public.ai_evaluation_rows(p_org, p_from, p_to) r
    cross join args
    where (p_agent is null or r.agent_id = p_agent)
      and (p_scorecard is null or r.scorecard_id = p_scorecard)
      and (p_state is null or case p_state
            when 'reviewed' then r.state in ('approved', 'adjusted')
            when 'current' then r.state <> 'superseded'
            else r.state = p_state
          end)
      and (p_result is null or case p_result
            when 'passed' then r.passed
            when 'failed' then not r.passed
            when 'critical' then r.critical
            else true
          end)
      and (args.q is null
           or r.original_filename ilike args.pat
           or r.external_ref ilike args.pat
           or r.customer_ref ilike args.pat
           or r.agent_name ilike args.pat
           or (args.hex ~ '^[0-9a-f]{4,32}$' and replace(r.call_id::text, '-', '') like args.hex || '%'))
  ),
  ordered as (
    select m.*,
           count(*) over () as total,
           row_number() over (
             order by
               case when p_sort = 'score' and not p_desc then m.final_pct end asc nulls last,
               case when p_sort = 'score' and p_desc then m.final_pct end desc nulls last,
               case when p_sort = 'agent' and not p_desc then lower(m.agent_name) end asc nulls last,
               case when p_sort = 'agent' and p_desc then lower(m.agent_name) end desc nulls last,
               case when not p_desc then m.evaluated_at end asc,
               m.evaluated_at desc,
               m.evaluation_id
           ) as rn
    from matched m
  )
  select o.evaluation_id, o.call_id, upper(left(replace(o.call_id::text, '-', ''), 8)),
         coalesce(o.external_ref, o.original_filename), o.call_at, o.agent_id, o.agent_name,
         o.scorecard_name, o.scorecard_version, o.model, o.evaluated_at, o.ai_pct, o.final_pct,
         o.passed, o.critical, o.state, o.changes, o.unsure, o.open_disputes, o.reviewer_id,
         o.reviewed_at, o.total
  from ordered o
  where o.rn > greatest(p_offset, 0)
    and o.rn <= greatest(p_offset, 0) + least(greatest(p_limit, 1), 100)
  order by o.rn;
$$;

-- The page's counts, for the same evaluations and filters.
create or replace function public.evaluation_summary(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_agent uuid default null,
  p_scorecard uuid default null
) returns table (
  evaluations bigint,
  superseded bigint,
  needs_review bigint,
  disputed bigint,
  approved bigint,
  adjusted bigint,
  ai_only bigint,
  unsure bigint,
  critical bigint
)
language sql stable security invoker set search_path = '' as $$
  select count(*),
         count(*) filter (where r.state = 'superseded'),
         count(*) filter (where r.state = 'needs_review'),
         count(*) filter (where r.state = 'disputed'),
         count(*) filter (where r.state = 'approved'),
         count(*) filter (where r.state = 'adjusted'),
         count(*) filter (where r.state = 'ai'),
         count(*) filter (where r.state <> 'superseded' and r.unsure > 0),
         count(*) filter (where r.state <> 'superseded' and r.critical)
  from public.ai_evaluation_rows(p_org, p_from, p_to) r
  where (p_agent is null or r.agent_id = p_agent)
    and (p_scorecard is null or r.scorecard_id = p_scorecard);
$$;

revoke all on function public.ai_evaluation_rows(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.evaluation_list(uuid, timestamptz, timestamptz, text, text, uuid, uuid, text, text, boolean, int, int) from public, anon;
revoke all on function public.evaluation_summary(uuid, timestamptz, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.ai_evaluation_rows(uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.evaluation_list(uuid, timestamptz, timestamptz, text, text, uuid, uuid, text, text, boolean, int, int) to authenticated, service_role;
grant execute on function public.evaluation_summary(uuid, timestamptz, timestamptz, uuid, uuid) to authenticated, service_role;
