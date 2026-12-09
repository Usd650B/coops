-- Demo requests from the public /demo page. Inserted only by the server (service role) after
-- validation + rate limiting; readable by super admins. No anon/authenticated insert policy.
create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  company text not null check (char_length(company) between 1 and 160),
  country text check (char_length(country) <= 80),
  monthly_calls text check (char_length(monthly_calls) <= 40),
  message text check (char_length(message) <= 2000),
  locale text not null default 'en' check (locale in ('en', 'sw')),
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.demo_requests enable row level security;

create policy demo_requests_admin_read on public.demo_requests
  for select to authenticated using (public.is_super_admin());
create policy demo_requests_admin_update on public.demo_requests
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

revoke all on public.demo_requests from anon;
grant select, update (status) on public.demo_requests to authenticated;
create index demo_requests_created_idx on public.demo_requests (created_at desc);
