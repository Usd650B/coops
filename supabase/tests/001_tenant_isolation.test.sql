-- Tenant isolation: a user in org A can never read or change org B.
-- Run with: npx supabase test db   (requires the local Supabase stack / CI)
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

-- Two users, two orgs.
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('00000000-0000-0000-0000-00000000000a', 'amina@a.test', '{"full_name":"Amina A"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'baraka@b.test', '{"full_name":"Baraka B"}', 'authenticated', 'authenticated');

-- Act as user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.create_organization('Org A Bank', 'bank', 'TZ', 1000) $$, 'A creates org A');

-- Act as user B
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.create_organization('Org B Telecom', 'telecom', 'KE', 500) $$, 'B creates org B');

select is((select count(*)::int from public.organizations), 1, 'B sees exactly one org');
select is((select name from public.organizations), 'Org B Telecom', 'B sees only org B');
select is((select count(*)::int from public.org_members), 1, 'B sees only own memberships');
select is((select count(*)::int from public.profiles), 1, 'B sees only own profile');

-- B tries to reach org A
select is(
  (with o as (select id from public.organizations where slug like 'org-a-bank%') select count(*)::int from o),
  0, 'org A id not discoverable by B');

update public.organizations set name = 'pwned' where slug like 'org-a-bank%';
select is((select count(*)::int from public.audit_logs where org_id is not null and action = 'org.created'), 1,
  'B only sees own org audit rows');

-- B cannot promote self to super admin
select throws_ok(
  $$ update public.profiles set is_super_admin = true where id = auth.uid() $$,
  '42501', null, 'cannot set is_super_admin');

-- B cannot call the rate limiter
select throws_ok($$ select public.hit_rate_limit('x', 1, 60) $$, '42501', null, 'rate limiter is service-role only');

-- Back to A: org A name unchanged, B not a member
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((select name from public.organizations), 'Org A Bank', 'org A untouched by B');
select is((select count(*)::int from public.org_members), 1, 'org A has only its owner');

-- Last owner cannot be removed
select throws_ok(
  $$ delete from public.org_members where user_id = auth.uid() $$,
  '23514', null, 'last owner cannot leave');

select * from finish();
rollback;
