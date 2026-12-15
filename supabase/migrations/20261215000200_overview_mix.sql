-- The Overview's mix of audited calls in a period: score tiers, customer sentiment, languages,
-- average call length and calls flagged for attention. Security invoker, so row-level security
-- decides whose calls count (an agent sees only their own), like the other analytics functions.
create or replace function public.overview_mix(
  p_org uuid, p_from timestamptz, p_to timestamptz, p_agent uuid default null
) returns table (
  audited bigint,
  avg_duration_ms numeric,
  excellent bigint,
  good bigint,
  review bigint,
  poor bigint,
  positive bigint,
  neutral bigint,
  negative bigint,
  flagged bigint,
  languages jsonb
)
language sql stable security invoker set search_path = '' as $$
  with a as (
    select c.duration_ms, c.customer_sentiment, c.languages, c.status,
           e.score_pct, e.auto_failed, e.compliance_failed
    from public.calls c
    join public.evaluations e on e.id = c.final_evaluation_id
    where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
      and (p_agent is null or c.agent_id = p_agent)
  ),
  langs as (
    select l as lang, count(*) as calls
    from a, unnest(a.languages) as l
    group by l
    order by count(*) desc
    limit 8
  )
  select count(*),
         round(avg(a.duration_ms)),
         count(*) filter (where a.score_pct >= 85),
         count(*) filter (where a.score_pct >= 70 and a.score_pct < 85),
         count(*) filter (where a.score_pct >= 50 and a.score_pct < 70),
         count(*) filter (where a.score_pct < 50),
         count(*) filter (where a.customer_sentiment = 'positive'),
         count(*) filter (where a.customer_sentiment = 'neutral'),
         count(*) filter (where a.customer_sentiment = 'negative'),
         count(*) filter (
           where a.status = 'needs_review' or a.auto_failed or a.compliance_failed
         ),
         coalesce(
           (select jsonb_agg(jsonb_build_object('lang', lang, 'calls', calls)) from langs),
           '[]'::jsonb
         )
  from a;
$$;

revoke all on function public.overview_mix(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.overview_mix(uuid, timestamptz, timestamptz, uuid)
  to authenticated, service_role;
