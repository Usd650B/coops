-- Open disputes on one agent's calls, newest first, for the agent profile. Reads through the
-- caller's row-level security, like a select on disputes and calls would. `total` counts every
-- match, so the page can say how many there are when it shows only the first few.
create or replace function public.agent_open_disputes(
  p_org uuid,
  p_agent uuid,
  p_limit integer default 20
) returns table (
  id uuid,
  call_id uuid,
  criterion_key text,
  created_at timestamptz,
  total bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.call_id, d.criterion_key, d.created_at, count(*) over () as total
  from public.disputes d
  join public.calls c on c.id = d.call_id and c.org_id = d.org_id
  where d.org_id = p_org
    and d.status = 'open'
    and c.agent_id = p_agent
  order by d.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

revoke execute on function public.agent_open_disputes(uuid, uuid, integer) from public, anon;
grant execute on function public.agent_open_disputes(uuid, uuid, integer)
  to authenticated, service_role;
