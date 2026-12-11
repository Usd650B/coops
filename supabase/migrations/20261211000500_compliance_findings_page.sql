-- Compliance findings on the calls' final evaluations in a period, a page at a time, for the
-- Compliance page. Row-level security applies (security invoker), and the quoted evidence is
-- never returned.
create or replace function public.compliance_findings_page(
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
         f.status, f.reasoning, f.start_ms, f.confidence, f.review_status, f.review_note,
         f.reviewed_by, f.reviewed_at, c.call_at, c.agent_id, a.display_name,
         count(*) over ()
  from public.calls c
  join public.compliance_findings f on f.evaluation_id = c.final_evaluation_id
  left join public.agents a on a.id = c.agent_id
  where c.org_id = p_org and c.call_at >= p_from and c.call_at < p_to
    and (p_rule is null or f.rule_key = p_rule)
    and case p_view
          when 'review' then f.review_status = 'open'
          when 'failed' then f.status = 'fail'
          when 'unclear' then f.status = 'unclear'
          when 'reviewed' then f.review_status in ('confirmed', 'disputed', 'dismissed')
          else f.status <> 'not_applicable'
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
