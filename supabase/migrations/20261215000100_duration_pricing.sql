-- Duration-based pricing.
--
-- Every scored call is charged at the rate for its monthly volume tier and its length band
-- (0-3, >3-6, >6-9, >9-12 and >12 minutes). Monthly plans pay a one-time setup fee on their
-- first invoice; annual plans get the annual discount and no setup fee. Scoring a call again
-- on a paid plan is charged at a share of its rate (50% by default); on the free trial it is
-- free and never uses a trial call.

-- ---------------------------------------------------------------------------
-- Price list
-- ---------------------------------------------------------------------------
alter table public.pricing_tiers add column band_rates_usd numeric(10, 4)[];
update public.pricing_tiers
  set band_rates_usd = array_fill(price_per_call_usd, array[5])
  where band_rates_usd is null;
alter table public.pricing_tiers
  alter column band_rates_usd set not null,
  add constraint pricing_tiers_band_rates_check
    check (array_length(band_rates_usd, 1) = 5 and 0 <= all (band_rates_usd));

alter table public.pricing_settings
  add column setup_fee_usd numeric(10, 2) not null default 288 check (setup_fee_usd >= 0),
  add column rescore_rate_pct numeric(5, 2) not null default 50
    check (rescore_rate_pct between 0 and 100),
  add column audio_retention_days integer not null default 90 check (audio_retention_days > 0),
  add column max_call_minutes integer not null default 15 check (max_call_minutes > 0),
  add column enterprise_from_calls integer not null default 100000
    check (enterprise_from_calls > 0);

comment on column public.pricing_tiers.band_rates_usd is
  'USD per scored call by length: 0-3, >3-6, >6-9, >9-12, >12 minutes';
comment on column public.pricing_tiers.price_per_call_usd is
  'The 0-3 minute rate, kept for older invoices and screens';

-- Replaces every tier at once (super admins only). Each tier: min_calls, max_calls (null for
-- the last), band_rates_usd (5 rates), sort_order.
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
  insert into public.pricing_tiers (min_calls, max_calls, price_per_call_usd, band_rates_usd, sort_order)
  select
    (t->>'min_calls')::int,
    nullif(t->>'max_calls', '')::int,
    (t->'band_rates_usd'->>0)::numeric,
    array(select jsonb_array_elements_text(t->'band_rates_usd')::numeric),
    (t->>'sort_order')::int
  from jsonb_array_elements(p_tiers) t;
end;
$$;

revoke all on function public.replace_pricing_tiers(jsonb) from public, anon;
grant execute on function public.replace_pricing_tiers(jsonb) to authenticated;

-- The price list: list rates per call in USD.
delete from public.pricing_tiers where true;
insert into public.pricing_tiers (min_calls, max_calls, price_per_call_usd, band_rates_usd, sort_order) values
  (0,     1001,  0.058, array[0.058, 0.081, 0.104, 0.137, 0.169]::numeric[], 1),
  (1001,  5001,  0.056, array[0.056, 0.079, 0.100, 0.133, 0.165]::numeric[], 2),
  (5001,  10001, 0.054, array[0.054, 0.075, 0.096, 0.129, 0.162]::numeric[], 3),
  (10001, 30001, 0.052, array[0.052, 0.071, 0.092, 0.121, 0.152]::numeric[], 4),
  (30001, null,  0.050, array[0.050, 0.069, 0.087, 0.113, 0.142]::numeric[], 5);

update public.pricing_settings set
  monthly_minimum_usd = 192,
  annual_discount_pct = 10,
  free_pilot_calls = 50,
  setup_fee_usd = 288,
  rescore_rate_pct = 50,
  audio_retention_days = 90,
  max_call_minutes = 15,
  enterprise_from_calls = 100000,
  calculator_max_calls = 100000,
  is_draft = false
where id;

-- ---------------------------------------------------------------------------
-- Metering: the length band of each scored call, and re-scores
-- ---------------------------------------------------------------------------
-- 0: up to 3 minutes, 1: over 3 up to 6, 2: up to 9, 3: up to 12, 4: over 12 (or unknown length: 0).
create or replace function public.duration_band(p_duration_ms integer)
returns smallint
language sql immutable set search_path = '' as $$
  select case
    when p_duration_ms is null or p_duration_ms <= 180000 then 0
    when p_duration_ms <= 360000 then 1
    when p_duration_ms <= 540000 then 2
    when p_duration_ms <= 720000 then 3
    else 4
  end::smallint;
$$;

alter table public.usage_events
  add column duration_band smallint not null default 0 check (duration_band between 0 and 4);

update public.usage_events u set duration_band = public.duration_band(c.duration_ms)
  from public.calls c where c.id = u.call_id;

-- A call scored again after its first score: charged at the re-score rate on paid plans.
create table public.rescore_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid references public.calls (id) on delete set null,
  occurred_at timestamptz not null default now(),
  duration_band smallint not null default 0 check (duration_band between 0 and 4),
  free boolean not null,                             -- on the free trial: not charged
  invoice_id uuid references public.invoices (id) on delete set null
);

create index rescore_events_org_time_idx on public.rescore_events (org_id, occurred_at);
create index rescore_events_uninvoiced_idx on public.rescore_events (org_id, occurred_at)
  where invoice_id is null and not free;

alter table public.rescore_events enable row level security;
create policy rescore_events_select on public.rescore_events for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or public.is_super_admin());
revoke insert, update, delete on public.rescore_events from authenticated, anon;
revoke all on public.rescore_events from anon;

create or replace function public.meter_scored_call() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_used integer;
  v_free integer;
  v_status public.subscription_status;
  v_band smallint := public.duration_band(new.duration_ms);
begin
  if new.billable and new.status in ('scored', 'needs_review')
     and old.status not in ('scored', 'needs_review') then
    perform pg_advisory_xact_lock(hashtextextended('usage:' || new.org_id::text, 0));
    if exists (select 1 from public.usage_events u where u.call_id = new.id) then
      -- Scored again: free on the trial, charged at the re-score rate on a paid plan.
      select s.status into v_status from public.subscriptions s where s.org_id = new.org_id;
      insert into public.rescore_events (org_id, call_id, duration_band, free)
        values (new.org_id, new.id, v_band, v_status is null or v_status = 'pilot');
      return new;
    end if;
    select count(*) into v_used from public.usage_events u where u.org_id = new.org_id;
    select s.free_pilot_calls into v_free from public.pricing_settings s;
    insert into public.usage_events (org_id, call_id, free, duration_band)
      values (new.org_id, new.id, v_used < coalesce(v_free, 0), v_band)
      on conflict (call_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.meter_scored_call() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invoices: lines per length band, re-scores and the setup fee
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column band_lines jsonb not null default '[]',
  add column rescore_calls integer not null default 0 check (rescore_calls >= 0),
  add column rescore_usd numeric(12, 2) not null default 0 check (rescore_usd >= 0),
  add column setup_fee_usd numeric(12, 2) not null default 0 check (setup_fee_usd >= 0);

comment on column public.invoices.band_lines is
  '[{band, calls, rate_usd, amount_usd}] for first-time scores, by length band';

-- Writes an invoice and attaches the period's uninvoiced paid usage and re-scores to it,
-- atomically. Idempotent per (org, period_start). Fails if usage changed since it was counted.
create or replace function public.create_invoice(p_invoice jsonb, p_expected_calls integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := (p_invoice->>'org_id')::uuid;
  v_start date := (p_invoice->>'period_start')::date;
  v_end date := (p_invoice->>'period_end')::date;
  v_cutoff timestamptz := (v_end::timestamp at time zone 'Africa/Dar_es_Salaam');
  v_id uuid;
  v_attached integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('usage:' || v_org::text, 0));
  select id into v_id from public.invoices where org_id = v_org and period_start = v_start;
  if found then
    return v_id;
  end if;
  insert into public.invoices (
    org_id, number, period_start, period_end, billing_period, calls, free_calls,
    price_per_call_usd, usage_usd, minimum_usd, minimum_applied, discount_pct, discount_usd,
    tax_label, tax_pct, tax_usd, total_usd, usd_to_tzs, bill_to, due_at,
    band_lines, rescore_calls, rescore_usd, setup_fee_usd
  ) values (
    v_org,
    'CP-' || to_char(v_start, 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0'),
    v_start, v_end, (p_invoice->>'billing_period')::public.billing_period,
    (p_invoice->>'calls')::integer, (p_invoice->>'free_calls')::integer,
    (p_invoice->>'price_per_call_usd')::numeric, (p_invoice->>'usage_usd')::numeric,
    (p_invoice->>'minimum_usd')::numeric, (p_invoice->>'minimum_applied')::boolean,
    (p_invoice->>'discount_pct')::numeric, (p_invoice->>'discount_usd')::numeric,
    p_invoice->>'tax_label', (p_invoice->>'tax_pct')::numeric, (p_invoice->>'tax_usd')::numeric,
    (p_invoice->>'total_usd')::numeric, (p_invoice->>'usd_to_tzs')::numeric,
    coalesce(p_invoice->'bill_to', '{}'::jsonb), (p_invoice->>'due_at')::timestamptz,
    coalesce(p_invoice->'band_lines', '[]'::jsonb),
    coalesce((p_invoice->>'rescore_calls')::integer, 0),
    coalesce((p_invoice->>'rescore_usd')::numeric, 0),
    coalesce((p_invoice->>'setup_fee_usd')::numeric, 0)
  ) returning id into v_id;

  update public.usage_events u set invoice_id = v_id
    where u.org_id = v_org and u.invoice_id is null and not u.free and u.occurred_at < v_cutoff;
  get diagnostics v_attached = row_count;
  if v_attached <> p_expected_calls then
    raise exception 'usage changed while invoicing (% vs %)', v_attached, p_expected_calls
      using errcode = '40001';
  end if;

  update public.rescore_events r set invoice_id = v_id
    where r.org_id = v_org and r.invoice_id is null and not r.free and r.occurred_at < v_cutoff;
  get diagnostics v_attached = row_count;
  if v_attached <> coalesce((p_invoice->>'rescore_calls')::integer, 0) then
    raise exception 're-scores changed while invoicing (% vs %)', v_attached,
      coalesce((p_invoice->>'rescore_calls')::integer, 0) using errcode = '40001';
  end if;
  return v_id;
end;
$$;

revoke all on function public.create_invoice(jsonb, integer) from public, anon, authenticated;
grant execute on function public.create_invoice(jsonb, integer) to service_role;
