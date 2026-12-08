-- Coops — Phase 1 foundation: identity, organizations, roles, invitations, audit, rate limits.
-- Every tenant table has RLS enabled. Helper functions are SECURITY DEFINER with a fixed
-- search_path so policies can check membership without recursive RLS evaluation.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.org_role as enum ('owner', 'admin', 'qa_lead', 'supervisor', 'agent', 'viewer');

create type public.industry as enum (
  'bank', 'telecom', 'mobile_money', 'insurance', 'utility', 'healthcare',
  'sacco', 'government', 'bpo', 'other'
);

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext not null,
  full_name text,
  avatar_url text,
  locale text not null default 'en' check (locale in ('en', 'sw')),
  is_super_admin boolean not null default false,
  last_org_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Organizations & membership
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  name text not null check (char_length(name) between 2 and 120),
  industry public.industry not null default 'other',
  country text not null default 'TZ' check (char_length(country) = 2),
  expected_monthly_calls integer not null default 0 check (expected_monthly_calls >= 0),
  data_residency text not null default 'eu-central' check (data_residency in ('eu-central', 'af-south', 'in-country-tz', 'in-country-ke')),
  retention_days_audio integer check (retention_days_audio is null or retention_days_audio between 1 and 3650),
  pii_redaction_enabled boolean not null default false,
  allowed_google_domain text check (allowed_google_domain is null or allowed_google_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  default_locale text not null default 'en' check (default_locale in ('en', 'sw')),
  onboarding_step text not null default 'invite' check (onboarding_step in ('invite', 'scorecard', 'calls', 'done')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null,
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_idx on public.org_members (user_id);

alter table public.profiles
  add constraint profiles_last_org_fk foreign key (last_org_id) references public.organizations (id) on delete set null;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  email extensions.citext not null,
  role public.org_role not null check (role <> 'owner'),
  token_hash text not null unique,           -- sha256(token), raw token only ever sent by email
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index invitations_org_idx on public.invitations (org_id);
create unique index invitations_pending_unique on public.invitations (org_id, email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Audit log (append-only) & auth rate limits
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,                     -- e.g. auth.sign_in, call.viewed, export.pdf
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (org_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create table public.auth_rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger organizations_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Profile bootstrap on sign-up
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS helper functions
-- ---------------------------------------------------------------------------
create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m where m.org_id = p_org and m.user_id = auth.uid()
  );
$$;

create or replace function public.org_role_of(p_org uuid) returns public.org_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.org_members m where m.org_id = p_org and m.user_id = auth.uid();
$$;

create or replace function public.has_org_role(p_org uuid, p_roles public.org_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.org_role_of(p_org) = any (p_roles), false);
$$;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.org_members a
    join public.org_members b on a.org_id = b.org_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

revoke all on function public.is_org_member(uuid), public.org_role_of(uuid),
  public.has_org_role(uuid, public.org_role[]), public.is_super_admin(),
  public.shares_org_with(uuid) from public;
grant execute on function public.is_org_member(uuid), public.org_role_of(uuid),
  public.has_org_role(uuid, public.org_role[]), public.is_super_admin(),
  public.shares_org_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Guard: an organization always keeps at least one owner; only owners touch owners.
-- ---------------------------------------------------------------------------
create or replace function public.guard_org_members() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := coalesce(new.org_id, old.org_id);
  v_actor_role public.org_role;
begin
  -- Service role (auth.uid() is null) and trusted definer RPCs are exempt from the role check.
  if auth.uid() is not null and coalesce(current_setting('coops.trusted_rpc', true), '') <> 'on' then
    v_actor_role := public.org_role_of(v_org);
    if (tg_op in ('UPDATE', 'DELETE') and old.role = 'owner')
       or (tg_op in ('INSERT', 'UPDATE') and new.role = 'owner') then
      if v_actor_role is distinct from 'owner' then
        raise exception 'Only owners can grant, change or remove the owner role' using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.role = 'owner' then
    if not exists (
      select 1 from public.org_members
      where org_id = v_org and role = 'owner' and user_id <> old.user_id
    ) and (tg_op = 'DELETE' or new.role <> 'owner') then
      -- Allow when the whole organization is being deleted (cascade).
      if exists (select 1 from public.organizations where id = v_org) then
        raise exception 'An organization must keep at least one owner' using errcode = '23514';
      end if;
    end if;
  end if;

  return coalesce(new, old);
end $$;

create trigger org_members_guard before insert or update or delete on public.org_members
  for each row execute function public.guard_org_members();

-- ---------------------------------------------------------------------------
-- RPC: create an organization (caller becomes owner) atomically
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(
  p_name text,
  p_industry public.industry,
  p_country text,
  p_expected_monthly_calls integer
) returns public.organizations
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_base text;
  v_slug text;
  v_org public.organizations;
  v_try integer := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  -- Throttle: at most 5 organizations per user.
  if (select count(*) from public.organizations where created_by = v_uid) >= 5 then
    raise exception 'Organization limit reached' using errcode = '54000';
  end if;

  v_base := trim(both '-' from regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'));
  v_base := left(coalesce(nullif(v_base, ''), 'org'), 40);
  if char_length(v_base) < 3 then v_base := v_base || '-org'; end if;
  v_slug := v_base;
  while exists (select 1 from public.organizations where slug = v_slug) loop
    v_try := v_try + 1;
    v_slug := v_base || '-' || substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 5);
    if v_try > 10 then raise exception 'Could not allocate slug'; end if;
  end loop;

  insert into public.organizations (slug, name, industry, country, expected_monthly_calls, created_by)
  values (v_slug, p_name, p_industry, upper(p_country), greatest(p_expected_monthly_calls, 0), v_uid)
  returning * into v_org;

  perform set_config('coops.trusted_rpc', 'on', true);
  insert into public.org_members (org_id, user_id, role) values (v_org.id, v_uid, 'owner');
  perform set_config('coops.trusted_rpc', 'off', true);
  update public.profiles set last_org_id = v_org.id where id = v_uid;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id)
  values (v_org.id, v_uid, 'org.created', 'organization', v_org.id::text);

  return v_org;
end $$;

revoke all on function public.create_organization(text, public.industry, text, integer) from public;
grant execute on function public.create_organization(text, public.industry, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: accept an invitation by raw token (hash compared in DB)
-- ---------------------------------------------------------------------------
create or replace function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.invitations;
  v_domain text;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select email into v_email from auth.users where id = v_uid;

  select * into v_inv from public.invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;

  if not found or v_inv.revoked_at is not null then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'Invitation already used' using errcode = '23505';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'Invitation expired' using errcode = '22023';
  end if;
  if lower(v_email) <> lower(v_inv.email::text) then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  select allowed_google_domain into v_domain from public.organizations where id = v_inv.org_id;
  if v_domain is not null and split_part(lower(v_email), '@', 2) <> lower(v_domain) then
    raise exception 'This organization only accepts @% accounts', v_domain using errcode = '42501';
  end if;

  insert into public.org_members (org_id, user_id, role)
  values (v_inv.org_id, v_uid, v_inv.role)
  on conflict (org_id, user_id) do nothing;

  update public.invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  update public.profiles set last_org_id = v_inv.org_id where id = v_uid;

  insert into public.audit_logs (org_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_inv.org_id, v_uid, 'invitation.accepted', 'invitation', v_inv.id::text,
          jsonb_build_object('role', v_inv.role));

  return v_inv.org_id;
end $$;

revoke all on function public.accept_invitation(text) from public;
grant execute on function public.accept_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: rate limit (fixed window). Called with the service role from auth actions.
-- ---------------------------------------------------------------------------
create or replace function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.auth_rate_limits (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = public.auth_rate_limits.hits + 1
  returning hits into v_hits;

  delete from public.auth_rate_limits where window_start < now() - interval '1 day';
  return v_hits <= p_limit;  -- true = allowed
end $$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.org_members enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;
alter table public.auth_rate_limits enable row level security;  -- no policies: service role only

-- profiles: see yourself and people you share an org with; edit only yourself.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id) or public.is_super_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Users may not promote themselves: restrict updatable columns.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, locale, last_org_id) on public.profiles to authenticated;

-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using (public.is_org_member(id) or public.is_super_admin());
create policy organizations_update on public.organizations for update to authenticated
  using (public.has_org_role(id, array['owner', 'admin']::public.org_role[]))
  with check (public.has_org_role(id, array['owner', 'admin']::public.org_role[]));
create policy organizations_delete on public.organizations for delete to authenticated
  using (public.has_org_role(id, array['owner']::public.org_role[]));
-- inserts only via create_organization()

-- org_members
create policy org_members_select on public.org_members for select to authenticated
  using (public.is_org_member(org_id) or public.is_super_admin());
create policy org_members_insert on public.org_members for insert to authenticated
  with check (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
create policy org_members_update on public.org_members for update to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]))
  with check (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
create policy org_members_delete on public.org_members for delete to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or user_id = auth.uid());

-- invitations: managed by owners/admins; acceptance goes through accept_invitation().
create policy invitations_select on public.invitations for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) and invited_by = auth.uid());
create policy invitations_update on public.invitations for update to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]))
  with check (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));

-- audit_logs: readable by owners/admins of the org (and the actor for their own sign-ins).
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    (org_id is not null and public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]))
    or (org_id is null and actor_id = auth.uid())
    or public.is_super_admin()
  );
-- No insert/update/delete policies: writes come from definer functions or the service role.
revoke insert, update, delete on public.audit_logs from authenticated, anon;

-- anon gets nothing on tenant tables.
revoke all on public.profiles, public.organizations, public.org_members, public.invitations,
  public.audit_logs, public.auth_rate_limits from anon;
