-- Replace all pricing tiers in one transaction (no window where the landing page has no tiers).
-- SECURITY INVOKER: RLS still requires a super admin.
create or replace function public.replace_pricing_tiers(p_tiers jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.pricing_tiers where true;
  insert into public.pricing_tiers (min_calls, max_calls, price_per_call_usd, sort_order)
  select (t->>'min_calls')::int, nullif(t->>'max_calls', '')::int, (t->>'price_per_call_usd')::numeric, (t->>'sort_order')::int
  from jsonb_array_elements(p_tiers) t;
end;
$$;

revoke all on function public.replace_pricing_tiers(jsonb) from public, anon;
grant execute on function public.replace_pricing_tiers(jsonb) to authenticated;
