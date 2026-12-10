-- Phase 7: billing.
-- Every organization starts on a free pilot (pricing_settings.free_pilot_calls scored calls, no
-- card). Each billable scored call is metered once in usage_events. After the pilot, calls are
-- audited only once an owner has set up billing. Invoices are issued monthly in arrears (East
-- Africa Time), priced by the volume tiers with a prorated monthly minimum, the annual discount
-- and optional tax, and paid through DPO Pay or Flutterwave hosted checkout.

create type public.subscription_status as enum ('pilot', 'active', 'past_due', 'suspended');
create type public.billing_period as enum ('monthly', 'annual');
create type public.invoice_status as enum ('open', 'paid', 'void');
create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'cancelled');
create type public.payment_provider as enum ('dpo', 'flutterwave', 'manual', 'test');

-- ---------------------------------------------------------------------------
-- Admin-editable billing terms (singleton row already exists)
-- ---------------------------------------------------------------------------
alter table public.pricing_settings
  add column invoice_due_days integer not null default 14 check (invoice_due_days between 1 and 90),
  add column suspend_after_days integer not null default 14 check (suspend_after_days between 1 and 365),
  add column tax_label text not null default 'VAT' check (char_length(tax_label) between 1 and 20),
  add column tax_pct numeric(5, 2) not null default 0 check (tax_pct between 0 and 100);

-- ---------------------------------------------------------------------------
-- Subscriptions: one per organization
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  status public.subscription_status not null default 'pilot',
  billing_period public.billing_period not null default 'monthly',
  activated_at timestamptz,
  activated_by uuid references auth.users (id) on delete set null,
  term_ends_at timestamptz,                         -- end of an annual commitment
  past_due_since timestamptz,
  billing_name text check (char_length(billing_name) <= 200),
  billing_email text check (char_length(billing_email) <= 320),
  tax_id text check (char_length(tax_id) <= 60),
  billing_address text check (char_length(billing_address) <= 500),
  preferred_currency text not null default 'USD' check (preferred_currency in ('USD', 'TZS')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

insert into public.subscriptions (org_id) select id from public.organizations
  on conflict do nothing;

create or replace function public.create_subscription_for_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscriptions (org_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger organizations_create_subscription after insert on public.organizations
  for each row execute function public.create_subscription_for_org();

-- ---------------------------------------------------------------------------
-- Invoices and payments
-- ---------------------------------------------------------------------------
create sequence public.invoice_number_seq;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete restrict,
  number text not null unique,
  period_start date not null,
  period_end date not null,                          -- exclusive
  status public.invoice_status not null default 'open',
  billing_period public.billing_period not null,
  calls integer not null check (calls >= 0),         -- billed calls
  free_calls integer not null default 0 check (free_calls >= 0),
  price_per_call_usd numeric(10, 4) not null,
  usage_usd numeric(12, 2) not null,
  minimum_usd numeric(12, 2) not null,               -- prorated minimum for the period
  minimum_applied boolean not null,
  discount_pct numeric(5, 2) not null default 0,
  discount_usd numeric(12, 2) not null default 0,
  tax_label text not null,
  tax_pct numeric(5, 2) not null default 0,
  tax_usd numeric(12, 2) not null default 0,
  total_usd numeric(12, 2) not null check (total_usd >= 0),
  usd_to_tzs numeric(12, 4) not null,
  bill_to jsonb not null default '{}',
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  paid_at timestamptz,
  voided_at timestamptz,
  void_reason text check (char_length(void_reason) <= 300),
  created_at timestamptz not null default now(),
  unique (org_id, period_start),
  check (period_end > period_start)
);

create index invoices_org_idx on public.invoices (org_id, period_start desc);
create index invoices_open_idx on public.invoices (due_at) where status = 'open';

create table public.payments (
  id uuid primary key default gen_random_uuid(),     -- also our reference at the provider
  org_id uuid not null references public.organizations (id) on delete restrict,
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  provider public.payment_provider not null,
  provider_ref text check (char_length(provider_ref) <= 200),
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null check (currency in ('USD', 'TZS')),
  status public.payment_status not null default 'pending',
  checkout_url text,
  failure_reason text check (char_length(failure_reason) <= 300),
  note text check (char_length(note) <= 300),        -- manual payments: bank reference etc.
  raw jsonb not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  last_checked_at timestamptz
);

create unique index payments_provider_ref_key on public.payments (provider, provider_ref)
  where provider_ref is not null;
create index payments_invoice_idx on public.payments (invoice_id, created_at desc);
create index payments_pending_idx on public.payments (created_at) where status = 'pending';
-- One successful payment settles an invoice.
create unique index payments_one_success_per_invoice on public.payments (invoice_id)
  where status = 'succeeded';

-- ---------------------------------------------------------------------------
-- Usage metering: one event per billable scored call
-- ---------------------------------------------------------------------------
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid unique references public.calls (id) on delete set null,
  occurred_at timestamptz not null default now(),
  free boolean not null,                             -- covered by the free pilot
  invoice_id uuid references public.invoices (id) on delete set null
);

create index usage_events_org_time_idx on public.usage_events (org_id, occurred_at);
create index usage_events_uninvoiced_idx on public.usage_events (org_id, occurred_at)
  where invoice_id is null and not free;

create or replace function public.meter_scored_call() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_used integer;
  v_free integer;
begin
  if new.billable and new.status in ('scored', 'needs_review')
     and old.status not in ('scored', 'needs_review') then
    perform pg_advisory_xact_lock(hashtextextended('usage:' || new.org_id::text, 0));
    if exists (select 1 from public.usage_events u where u.call_id = new.id) then
      return new;                                    -- graded again: metered once
    end if;
    select count(*) into v_used from public.usage_events u where u.org_id = new.org_id;
    select s.free_pilot_calls into v_free from public.pricing_settings s;
    insert into public.usage_events (org_id, call_id, free)
      values (new.org_id, new.id, v_used < coalesce(v_free, 0))
      on conflict (call_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger calls_meter_usage after update of status on public.calls
  for each row execute function public.meter_scored_call();

-- Calls scored before billing existed count toward the pilot, oldest first.
insert into public.usage_events (org_id, call_id, occurred_at, free)
select c.org_id, c.id, coalesce(c.graded_at, c.created_at),
       row_number() over (partition by c.org_id order by coalesce(c.graded_at, c.created_at))
         <= (select free_pilot_calls from public.pricing_settings)
from public.calls c
where c.billable and c.status in ('scored', 'needs_review')
on conflict (call_id) do nothing;

-- ---------------------------------------------------------------------------
-- Audit decision: the free pilot and unpaid invoices gate auditing
-- ---------------------------------------------------------------------------
-- New reasons (not audited): pilot_used (free pilot calls used, billing not set up),
-- billing_paused (an invoice is overdue past the grace period).
create or replace function public.billing_allows_audit(p_org uuid, p_exclude_call uuid default null)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_status public.subscription_status;
  v_free integer;
  v_used integer;
begin
  select s.status into v_status from public.subscriptions s where s.org_id = p_org;
  if v_status = 'suspended' then
    return 'billing_paused';
  end if;
  if v_status is null or v_status = 'pilot' then
    select ps.free_pilot_calls into v_free from public.pricing_settings ps;
    -- Audited calls that have not failed: in-flight ones count, so the pilot is never overrun.
    select count(*) into v_used from public.calls x
      where x.org_id = p_org and x.audited and x.status not in ('failed', 'uploading')
        and (p_exclude_call is null or x.id <> p_exclude_call);
    if v_used >= coalesce(v_free, 0) then
      return 'pilot_used';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.billing_allows_audit(uuid, uuid) from public, anon, authenticated;
grant execute on function public.billing_allows_audit(uuid, uuid) to service_role;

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
  v_block text;
begin
  select id, org_id, source, agent_id, duration_ms into c from public.calls where id = p_call_id;
  if not found then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('audit:' || c.org_id::text, 0));
  v_block := public.billing_allows_audit(c.org_id, c.id);
  select * into p from public.audit_policies where org_id = c.org_id;

  if v_block is not null then
    v_audited := false; v_reason := v_block;
  elsif c.source = 'upload' and (not found or not p.apply_to_uploads) then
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

-- ---------------------------------------------------------------------------
-- Owner actions (SECURITY DEFINER, checked here)
-- ---------------------------------------------------------------------------
create or replace function public.update_billing_details(
  p_org uuid, p_name text, p_email text, p_tax_id text, p_address text, p_currency text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_org_role(p_org, array['owner']::public.org_role[]) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.subscriptions
    set billing_name = nullif(btrim(p_name), ''),
        billing_email = nullif(btrim(p_email), ''),
        tax_id = nullif(btrim(p_tax_id), ''),
        billing_address = nullif(btrim(p_address), ''),
        preferred_currency = p_currency
    where org_id = p_org;
end;
$$;

-- Starts paid billing (from the pilot), or switches a monthly plan to an annual commitment.
create or replace function public.activate_billing(p_org uuid, p_period public.billing_period)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.subscriptions%rowtype;
begin
  if not public.has_org_role(p_org, array['owner']::public.org_role[]) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into s from public.subscriptions where org_id = p_org for update;
  if s.billing_name is null or s.billing_email is null then
    raise exception 'billing details missing' using errcode = '22023';
  end if;
  if s.status = 'pilot' then
    update public.subscriptions
      set status = 'active', billing_period = p_period, activated_at = now(), activated_by = auth.uid(),
          term_ends_at = case when p_period = 'annual' then now() + interval '1 year' end
      where org_id = p_org;
  elsif p_period = 'annual' and s.billing_period = 'monthly' then
    update public.subscriptions
      set billing_period = 'annual', term_ends_at = now() + interval '1 year'
      where org_id = p_org;
  end if;
  -- annual → monthly waits for the end of the term (handled by the daily billing job)
end;
$$;

revoke all on function public.update_billing_details(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.update_billing_details(uuid, text, text, text, text, text) to authenticated;
revoke all on function public.activate_billing(uuid, public.billing_period) from public, anon;
grant execute on function public.activate_billing(uuid, public.billing_period) to authenticated;

-- ---------------------------------------------------------------------------
-- Service-role helpers used by the billing jobs
-- ---------------------------------------------------------------------------
-- Writes an invoice and attaches the period's uninvoiced paid usage to it, atomically.
-- Idempotent per (org, period_start). Fails if the usage changed since it was counted.
create or replace function public.create_invoice(p_invoice jsonb, p_expected_calls integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := (p_invoice->>'org_id')::uuid;
  v_start date := (p_invoice->>'period_start')::date;
  v_end date := (p_invoice->>'period_end')::date;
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
    tax_label, tax_pct, tax_usd, total_usd, usd_to_tzs, bill_to, due_at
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
    coalesce(p_invoice->'bill_to', '{}'::jsonb), (p_invoice->>'due_at')::timestamptz
  ) returning id into v_id;

  update public.usage_events u set invoice_id = v_id
    where u.org_id = v_org and u.invoice_id is null and not u.free
      and u.occurred_at < (v_end::timestamp at time zone 'Africa/Dar_es_Salaam');
  get diagnostics v_attached = row_count;
  if v_attached <> p_expected_calls then
    raise exception 'usage changed while invoicing (% vs %)', v_attached, p_expected_calls
      using errcode = '40001';
  end if;
  return v_id;
end;
$$;

-- Marks a payment succeeded and its invoice paid; brings an overdue subscription back.
create or replace function public.settle_payment(p_payment uuid, p_raw jsonb default '{}')
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  pay public.payments%rowtype;
begin
  select * into pay from public.payments where id = p_payment for update;
  if not found or pay.status = 'succeeded' then
    return false;
  end if;
  update public.payments
    set status = 'succeeded', completed_at = now(), last_checked_at = now(), failure_reason = null,
        raw = pay.raw || coalesce(p_raw, '{}'::jsonb)
    where id = p_payment;
  update public.invoices set status = 'paid', paid_at = now()
    where id = pay.invoice_id and status = 'open';
  perform public.refresh_billing_status(pay.org_id);
  return true;
end;
$$;

-- past_due while an invoice is unpaid after its due date; suspended once overdue past the
-- grace period; active again when nothing is overdue.
create or replace function public.refresh_billing_status(p_org uuid)
returns public.subscription_status
language plpgsql security definer set search_path = '' as $$
declare
  s public.subscriptions%rowtype;
  v_oldest timestamptz;
  v_grace integer;
  v_next public.subscription_status;
begin
  select * into s from public.subscriptions where org_id = p_org for update;
  if not found or s.status = 'pilot' then
    return s.status;
  end if;
  select min(due_at) into v_oldest from public.invoices
    where org_id = p_org and status = 'open' and due_at < now();
  select suspend_after_days into v_grace from public.pricing_settings;
  v_next := case
    when v_oldest is null then 'active'
    when v_oldest + make_interval(days => coalesce(v_grace, 14)) < now() then 'suspended'
    else 'past_due'
  end;
  update public.subscriptions
    set status = v_next, past_due_since = case when v_oldest is null then null else v_oldest end,
        -- an annual commitment that has ended continues monthly
        billing_period = case when s.term_ends_at is not null and s.term_ends_at <= now() then 'monthly' else s.billing_period end,
        term_ends_at = case when s.term_ends_at is not null and s.term_ends_at <= now() then null else s.term_ends_at end
    where org_id = p_org;
  return v_next;
end;
$$;

revoke all on function public.create_invoice(jsonb, integer) from public, anon, authenticated;
revoke all on function public.settle_payment(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.refresh_billing_status(uuid) from public, anon, authenticated;
grant execute on function public.create_invoice(jsonb, integer) to service_role;
grant execute on function public.settle_payment(uuid, jsonb) to service_role;
grant execute on function public.refresh_billing_status(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- RLS: owners and admins read their organization's billing; super admins read and correct
-- everything. All other writes go through the functions above or the service role.
-- ---------------------------------------------------------------------------
alter table public.subscriptions enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.usage_events enable row level security;

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or public.is_super_admin());
create policy invoices_select on public.invoices for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or public.is_super_admin());
create policy payments_select on public.payments for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or public.is_super_admin());
create policy usage_events_select on public.usage_events for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]) or public.is_super_admin());

revoke insert, update, delete on public.subscriptions, public.invoices, public.payments,
  public.usage_events from authenticated, anon;
revoke all on public.subscriptions, public.invoices, public.payments, public.usage_events from anon;
revoke all on sequence public.invoice_number_seq from public, anon, authenticated;
-- Trigger functions: never callable through the API.
revoke all on function public.create_subscription_for_org() from public, anon, authenticated;
revoke all on function public.meter_scored_call() from public, anon, authenticated;
