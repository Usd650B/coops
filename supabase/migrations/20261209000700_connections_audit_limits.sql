-- Phase 3b: phone-system connections (API keys, Amazon Connect, Genesys Cloud) and audit limits.
--
-- Calls can now arrive from a connected phone system as well as from manual upload. Each
-- organization sets how many of those calls Coops audits (all, a percentage, and/or a cap per
-- day, week or month). Calls left out are kept as "not_sampled" for 7 days so a reviewer can
-- still pull one in, then their audio is deleted.

create type public.call_source as enum ('upload', 'api', 'amazon_connect', 'genesys_cloud');

-- ---------------------------------------------------------------------------
-- API keys (for phone systems that push recordings). Only a SHA-256 hash is stored.
-- ---------------------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  prefix text not null check (char_length(prefix) between 8 and 24),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null default '{calls:write}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_org_idx on public.api_keys (org_id, created_at desc);
alter table public.api_keys enable row level security;
create policy api_keys_select on public.api_keys for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
-- Writes go through server actions (permission-checked) with the service role.
revoke select on public.api_keys from authenticated;
grant select (id, org_id, name, prefix, scopes, created_by, created_at, last_used_at, revoked_at)
  on public.api_keys to authenticated;

-- ---------------------------------------------------------------------------
-- Pull connections to cloud contact-center platforms.
-- `config` holds non-secret settings (region, bucket, instance); `secret_ciphertext` holds
-- AES-256-GCM encrypted credentials and is never readable by signed-in users.
-- ---------------------------------------------------------------------------
create table public.phone_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('amazon_connect', 'genesys_cloud')),
  name text not null check (char_length(name) between 1 and 60),
  config jsonb not null default '{}'::jsonb,
  secret_ciphertext text not null,
  status text not null default 'active' check (status in ('active', 'paused', 'error')),
  cursor jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  last_success_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  calls_received integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index phone_connections_org_idx on public.phone_connections (org_id);
create index phone_connections_active_idx on public.phone_connections (status) where status <> 'paused';
create trigger phone_connections_updated_at before update on public.phone_connections
  for each row execute function public.set_updated_at();
alter table public.phone_connections enable row level security;
create policy phone_connections_select on public.phone_connections for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
revoke select on public.phone_connections from authenticated;
grant select (id, org_id, kind, name, config, status, last_synced_at, last_success_at, last_error,
  calls_received, created_by, created_at, updated_at) on public.phone_connections to authenticated;

-- ---------------------------------------------------------------------------
-- Audit limits (one per organization; absent = audit every call)
-- ---------------------------------------------------------------------------
create table public.audit_policies (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  mode text not null default 'all' check (mode in ('all', 'sample')),
  sample_percent smallint check (sample_percent is null or sample_percent between 1 and 100),
  cap_count integer check (cap_count is null or cap_count between 1 and 10000000),
  cap_period text not null default 'month' check (cap_period in ('day', 'week', 'month')),
  agent_minimum smallint check (agent_minimum is null or agent_minimum between 1 and 1000),
  agent_minimum_period text not null default 'week' check (agent_minimum_period in ('day', 'week', 'month')),
  min_duration_seconds integer not null default 0 check (min_duration_seconds between 0 and 3600),
  apply_to_uploads boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.audit_policies enable row level security;
create policy audit_policies_select on public.audit_policies for select to authenticated
  using (public.is_org_member(org_id));
revoke insert, update, delete on public.audit_policies from authenticated;

-- ---------------------------------------------------------------------------
-- Calls: where they came from and whether they are audited
-- ---------------------------------------------------------------------------
alter table public.calls
  add column source public.call_source not null default 'upload',
  add column connection_id uuid references public.phone_connections (id) on delete set null,
  add column external_ref text check (external_ref is null or char_length(external_ref) <= 200),
  add column audited boolean not null default true,
  add column audit_reason text check (audit_reason is null or char_length(audit_reason) <= 40),
  add column audio_expires_at timestamptz;
alter table public.calls alter column file_sha256 drop not null;   -- connected calls hash once fetched
create unique index calls_org_source_ref_uq on public.calls (org_id, source, external_ref)
  where external_ref is not null;
create index calls_org_audited_idx on public.calls (org_id, created_at) where audited;
create index calls_not_sampled_expiry_idx on public.calls (audio_expires_at)
  where status = 'not_sampled';

-- Where to fetch a connected call's audio (recording URL, S3 key, Genesys ids). Server-only:
-- RLS on, no policies.
create table public.call_source_refs (
  call_id uuid primary key references public.calls (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.call_source_refs enable row level security;
revoke all on public.call_source_refs from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Period maths in the organization's local time (East/Central Africa: no daylight saving)
-- ---------------------------------------------------------------------------
create or replace function public.org_utc_offset(p_org uuid) returns interval
language sql stable security definer set search_path = '' as $$
  select case when o.country in ('RW', 'BI', 'MW', 'ZM', 'ZW', 'MZ', 'CD')
    then interval '2 hours' else interval '3 hours' end
  from public.organizations o where o.id = p_org;
$$;

create or replace function public.audit_period_start(p_org uuid, p_period text, p_now timestamptz default now())
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select (date_trunc(p_period, (p_now at time zone 'UTC') + public.org_utc_offset(p_org))
          - public.org_utc_offset(p_org)) at time zone 'UTC';
$$;

-- Calls audited in the current period (for the settings page and dashboard).
create or replace function public.audit_usage(p_org uuid, p_period text)
returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.is_org_member(p_org) then (
    select count(*)::integer from public.calls c
    where c.org_id = p_org and c.audited
      and c.status <> 'uploading'
      and c.created_at >= public.audit_period_start(p_org, p_period)
  ) end;
$$;

-- ---------------------------------------------------------------------------
-- Decide whether a newly arrived call is audited. Serialised per organization so a cap is
-- never exceeded when many calls arrive at once. Service role only.
-- Reasons: upload, all, sampled, agent_minimum (audited); too_short, limit_reached,
-- not_selected (not audited).
-- ---------------------------------------------------------------------------
create or replace function public.decide_audit(p_call_id uuid)
returns table (out_audited boolean, out_reason text)
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  p public.audit_policies%rowtype;
  v_used integer;
  v_agent_used integer;
  v_recent integer;
  v_days numeric;
  v_expected numeric;
  v_prob numeric := 1;
  v_audited boolean;
  v_reason text;
begin
  select id, org_id, source, agent_id, duration_ms into c from public.calls where id = p_call_id;
  if not found then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('audit:' || c.org_id::text, 0));
  select * into p from public.audit_policies where org_id = c.org_id;

  if c.source = 'upload' and (not found or not p.apply_to_uploads) then
    v_audited := true; v_reason := 'upload';
  elsif p.org_id is null then
    v_audited := true; v_reason := 'all';
  elsif p.min_duration_seconds > 0 and c.duration_ms is not null
        and c.duration_ms < p.min_duration_seconds * 1000 then
    v_audited := false; v_reason := 'too_short';
  elsif p.mode = 'all' then
    v_audited := true; v_reason := 'all';
  else
    select count(*) into v_used from public.calls x
      where x.org_id = c.org_id and x.audited and x.id <> c.id and x.status <> 'uploading'
        and x.created_at >= public.audit_period_start(c.org_id, p.cap_period);
    if p.cap_count is not null and v_used >= p.cap_count then
      v_audited := false; v_reason := 'limit_reached';
    else
      if p.agent_minimum is not null and c.agent_id is not null then
        select count(*) into v_agent_used from public.calls x
          where x.org_id = c.org_id and x.agent_id = c.agent_id and x.audited and x.id <> c.id
            and x.created_at >= public.audit_period_start(c.org_id, p.agent_minimum_period);
        if v_agent_used < p.agent_minimum then
          v_audited := true; v_reason := 'agent_minimum';
        end if;
      end if;
      if v_audited is null then
        if p.sample_percent is not null then
          v_prob := p.sample_percent / 100.0;
        elsif p.cap_count is not null then
          -- Spread the cap over the period using the last 28 days of connected-call volume.
          select count(*) into v_recent from public.calls x
            where x.org_id = c.org_id and x.source <> 'upload'
              and x.created_at >= now() - interval '28 days';
          v_days := case p.cap_period when 'day' then 1 when 'week' then 7 else 30.44 end;
          v_expected := v_recent * v_days / 28.0;
          v_prob := case when v_expected < 1 then 1 else least(1, p.cap_count / v_expected) end;
        end if;
        if random() < v_prob then
          v_audited := true; v_reason := 'sampled';
        else
          v_audited := false; v_reason := 'not_selected';
        end if;
      end if;
    end if;
  end if;

  update public.calls
    set audited = v_audited,
        audit_reason = v_reason,
        audio_expires_at = case when v_audited then null else now() + interval '7 days' end
    where id = c.id;
  return query select v_audited, v_reason;
end;
$$;

revoke all on function public.decide_audit(uuid) from public, anon, authenticated;
grant execute on function public.decide_audit(uuid) to service_role;
revoke all on function public.org_utc_offset(uuid), public.audit_period_start(uuid, text, timestamptz)
  from public, anon;
grant execute on function public.org_utc_offset(uuid), public.audit_period_start(uuid, text, timestamptz)
  to authenticated, service_role;
revoke all on function public.audit_usage(uuid, text) from public, anon;
grant execute on function public.audit_usage(uuid, text) to authenticated, service_role;
