-- Daily activity for the Overview: per local day, how many calls arrived (uploaded or from a
-- phone system), finished preparation (transcribed and speakers separated) and were audited, with
-- the audited calls' QA score and critical failures. Days are the organization's local days,
-- given as a whole-hour offset from UTC. Security invoker: row-level security decides what is seen.
create or replace function public.daily_activity(
  p_org uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_offset_hours integer default 0
) returns table (
  day date,
  received bigint,
  prepared bigint,
  audited bigint,
  scored bigint,
  score_sum numeric,
  critical bigint
)
language sql stable security invoker set search_path = '' as $$
  with shift as (select make_interval(hours => coalesce(p_offset_hours, 0)) as s),
  days as (
    select d::date as day
    from shift,
         generate_series((p_from + shift.s)::date, (p_to + shift.s - interval '1 microsecond')::date,
                         interval '1 day') d
  ),
  received as (
    select (c.created_at + shift.s)::date as day, count(*) as n
    from public.calls c, shift
    where c.org_id = p_org and c.status <> 'uploading'
      and c.created_at >= p_from and c.created_at < p_to
    group by 1
  ),
  prepared as (
    select (c.transcribed_at + shift.s)::date as day, count(*) as n
    from public.calls c, shift
    where c.org_id = p_org
      and c.transcribed_at >= p_from and c.transcribed_at < p_to
    group by 1
  ),
  audited as (
    select (c.graded_at + shift.s)::date as day,
           count(*) as n,
           count(e.score_pct) as scored,
           coalesce(sum(e.score_pct), 0) as score_sum,
           count(*) filter (where coalesce(e.auto_failed or e.compliance_failed, false)) as critical
    from public.calls c
    cross join shift
    left join public.evaluations e on e.id = c.final_evaluation_id
    where c.org_id = p_org and c.status in ('scored', 'needs_review')
      and c.graded_at >= p_from and c.graded_at < p_to
    group by 1
  )
  select d.day,
         coalesce(r.n, 0), coalesce(p.n, 0), coalesce(a.n, 0),
         coalesce(a.scored, 0), coalesce(a.score_sum, 0), coalesce(a.critical, 0)
  from days d
  left join received r on r.day = d.day
  left join prepared p on p.day = d.day
  left join audited a on a.day = d.day
  order by d.day;
$$;

revoke all on function public.daily_activity(uuid, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.daily_activity(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;
