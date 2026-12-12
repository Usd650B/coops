-- Coaching records: how an agent did before and after a completed coaching session.
--
-- For each completed session, the agent's audited calls (by when the call took place) in the
-- p_days before the session was completed and in the p_days after it: the number of calls, the
-- sum of their final scores, and how often the session's focus criteria were met on them. The
-- page turns the sums into averages and rates, and decides when there are enough calls to say.
-- Security invoker: the caller's row-level security decides which sessions and calls count.

create or replace function public.coaching_effect(
  p_org uuid,
  p_sessions uuid[],
  p_days integer default 30
) returns table (
  session_id uuid,
  before_calls bigint,
  before_score_sum numeric,
  before_applicable bigint,
  before_met bigint,
  after_calls bigint,
  after_score_sum numeric,
  after_applicable bigint,
  after_met bigint
)
language sql stable security invoker set search_path = '' as $$
  with s as (
    select cs.id, cs.agent_id, cs.focus_keys, cs.completed_at as t,
           make_interval(days => greatest(1, least(coalesce(p_days, 30), 180))) as span
    from public.coaching_sessions cs
    where cs.org_id = p_org
      and cs.id = any(p_sessions)
      and cs.status = 'completed'
      and cs.completed_at is not null
  ),
  k as (
    select s.id as session_id, e.id as evaluation_id, e.score_pct,
           c.call_at >= s.t as after
    from s
    join public.calls c
      on c.org_id = p_org
     and c.agent_id = s.agent_id
     and c.call_at >= s.t - s.span
     and c.call_at < s.t + s.span
    join public.evaluations e on e.id = c.final_evaluation_id
  ),
  sc as (
    select k.session_id, k.after, count(*) as calls, coalesce(sum(k.score_pct), 0) as score_sum
    from k
    group by k.session_id, k.after
  ),
  cr as (
    select k.session_id, k.after,
           count(*) filter (where x.verdict <> 'not_applicable') as applicable,
           count(*) filter (where x.verdict = 'met') as met
    from k
    join s on s.id = k.session_id
    join public.criterion_scores x
      on x.evaluation_id = k.evaluation_id
     and x.criterion_key = any(s.focus_keys)
    group by k.session_id, k.after
  )
  select s.id,
         coalesce(b.calls, 0), coalesce(b.score_sum, 0),
         coalesce(bc.applicable, 0), coalesce(bc.met, 0),
         coalesce(a.calls, 0), coalesce(a.score_sum, 0),
         coalesce(ac.applicable, 0), coalesce(ac.met, 0)
  from s
  left join sc b on b.session_id = s.id and not b.after
  left join sc a on a.session_id = s.id and a.after
  left join cr bc on bc.session_id = s.id and not bc.after
  left join cr ac on ac.session_id = s.id and ac.after;
$$;

revoke all on function public.coaching_effect(uuid, uuid[], integer) from public, anon;
grant execute on function public.coaching_effect(uuid, uuid[], integer) to authenticated, service_role;
