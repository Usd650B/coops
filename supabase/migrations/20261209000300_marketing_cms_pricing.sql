-- Phase 2: marketing CMS (UGC + testimonials) and admin-editable pricing.
-- Public (anon) can read only rows that are published AND have confirmed consent.
-- Writes are limited to super admins.

-- ---------------------------------------------------------------------------
-- UGC assets (short vertical videos, floor/huddle photos)
-- ---------------------------------------------------------------------------
create type public.ugc_kind as enum ('video', 'photo');
create type public.video_source as enum ('mux', 'cloudflare', 'storage');

create table public.ugc_assets (
  id uuid primary key default gen_random_uuid(),
  kind public.ugc_kind not null,
  title text not null check (char_length(title) between 1 and 160),
  person_name text,
  person_role text,
  company text,
  -- video: either a CDN playback id (mux / cloudflare) or a file in the `marketing` bucket
  video_source public.video_source,
  playback_id text,
  cloudflare_customer_code text,       -- needed to build Cloudflare Stream URLs
  storage_path text,                   -- photo, or self-hosted video file
  poster_path text,                    -- optional custom poster in `marketing` bucket
  captions_path text,                  -- WebVTT in `marketing` bucket (required for published videos)
  alt_text text,                       -- required for published photos
  width integer,
  height integer,
  blur_data_url text,                  -- tiny base64 placeholder for next/image
  consent_confirmed boolean not null default false,
  consent_note text,                   -- where/how consent was recorded
  published boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ugc_publish_requires_consent check (not published or consent_confirmed),
  constraint ugc_video_has_source check (
    kind <> 'video' or (
      (video_source in ('mux', 'cloudflare') and playback_id is not null)
      or (video_source = 'storage' and storage_path is not null)
    )
  ),
  constraint ugc_cloudflare_code check (video_source is distinct from 'cloudflare' or cloudflare_customer_code is not null),
  constraint ugc_photo_has_file check (kind <> 'photo' or storage_path is not null),
  constraint ugc_published_video_captions check (not published or kind <> 'video' or captions_path is not null),
  constraint ugc_published_photo_alt check (not published or kind <> 'photo' or nullif(trim(alt_text), '') is not null)
);
create index ugc_assets_public_idx on public.ugc_assets (kind, sort_order) where published and consent_confirmed;
create trigger ugc_assets_updated_at before update on public.ugc_assets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Testimonials (real quotes only, with consent)
-- ---------------------------------------------------------------------------
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  quote text not null check (char_length(quote) between 10 and 600),
  locale text not null default 'en' check (locale in ('en', 'sw')),
  person_name text not null,
  person_role text,
  company text,
  photo_path text,
  consent_confirmed boolean not null default false,
  consent_note text,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint testimonials_publish_requires_consent check (not published or consent_confirmed)
);
create trigger testimonials_updated_at before update on public.testimonials
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pricing (global, admin-editable; amounts in USD, TZS shown via fx rate)
-- ---------------------------------------------------------------------------
create table public.pricing_settings (
  id boolean primary key default true check (id),           -- singleton row
  free_pilot_calls integer not null check (free_pilot_calls >= 0),
  monthly_minimum_usd numeric(12, 2) not null check (monthly_minimum_usd >= 0),
  annual_discount_pct numeric(5, 2) not null check (annual_discount_pct between 0 and 100),
  usd_to_tzs numeric(12, 4) not null check (usd_to_tzs > 0),
  calculator_max_calls integer not null default 200000 check (calculator_max_calls > 0),
  is_draft boolean not null default true,                     -- shows "draft pricing" note in dev until confirmed
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.pricing_tiers (
  id uuid primary key default gen_random_uuid(),
  min_calls integer not null check (min_calls >= 0),
  max_calls integer check (max_calls is null or max_calls > min_calls),
  price_per_call_usd numeric(10, 4) not null check (price_per_call_usd >= 0),
  sort_order integer not null default 0,
  unique (min_calls)
);

create table public.pricing_plans (
  key text primary key check (key ~ '^[a-z0-9-]+$'),
  name_en text not null,
  name_sw text not null,
  tagline_en text not null,
  tagline_sw text not null,
  price_label_en text not null,      -- e.g. "Free", "From $0.05 / call", "Custom"
  price_label_sw text not null,
  features_en text[] not null default '{}',
  features_sw text[] not null default '{}',
  cta_label_en text not null,
  cta_label_sw text not null,
  cta_href text not null,
  highlighted boolean not null default false,
  sort_order integer not null default 0
);

create trigger pricing_settings_updated_at before update on public.pricing_settings
  for each row execute function public.set_updated_at();

-- DRAFT values. Edit in /admin/pricing before launch (is_draft flips to false on save).
insert into public.pricing_settings (free_pilot_calls, monthly_minimum_usd, annual_discount_pct, usd_to_tzs)
values (50, 99, 10, 2600);

insert into public.pricing_tiers (min_calls, max_calls, price_per_call_usd, sort_order) values
  (0, 2000, 0.15, 1),
  (2000, 10000, 0.10, 2),
  (10000, 50000, 0.07, 3),
  (50000, null, 0.05, 4);

insert into public.pricing_plans
  (key, name_en, name_sw, tagline_en, tagline_sw, price_label_en, price_label_sw,
   features_en, features_sw, cta_label_en, cta_label_sw, cta_href, highlighted, sort_order)
values
  ('pilot', 'Pilot', 'Majaribio',
   'Prove it on your own calls.', 'Ithibitishe kwa simu zako mwenyewe.',
   'Free', 'Bure',
   array['First 50 scored calls free', 'Import your existing scorecard', 'Swahili–English transcription', 'Compliance alerts with timestamps', 'No card required'],
   array['Simu 50 za kwanza bure', 'Leta fomu yako ya tathmini', 'Unukuzi wa Kiswahili na Kiingereza', 'Tahadhari za utiifu zenye muda', 'Hakuna kadi inayohitajika'],
   'Start free', 'Anza bure', '/signup', false, 1),
  ('growth', 'Growth', 'Ukuaji',
   'Every call scored, billed per call.', 'Kila simu inapimwa, unalipia kwa simu.',
   'Per scored call', 'Kwa kila simu iliyopimwa',
   array['Volume pricing per scored call', 'Unlimited scorecards and users', 'Calibration, disputes and coaching', 'Morning huddle briefs', 'PDF and Excel exports', 'Pay by DPO Pay or Flutterwave'],
   array['Bei kwa wingi wa simu zilizopimwa', 'Fomu na watumiaji bila kikomo', 'Ulinganisho, rufaa na ufundishaji', 'Muhtasari wa kikao cha asubuhi', 'Ripoti za PDF na Excel', 'Lipa kwa DPO Pay au Flutterwave'],
   'Start free', 'Anza bure', '/signup', true, 2),
  ('enterprise', 'Enterprise', 'Taasisi',
   'For regulated, high-volume centers.', 'Kwa vituo vikubwa vinavyosimamiwa.',
   'Custom', 'Kwa makubaliano',
   array['Everything in Growth', 'Telephony integrations (Asterisk, 3CX, Genesys, Avaya)', 'SFTP and API ingestion', 'Data-residency options', 'Custom retention and PII redaction', 'Dedicated onboarding'],
   array['Kila kitu kilichopo kwenye Ukuaji', 'Muunganisho wa mifumo ya simu', 'Kupakia kwa SFTP na API', 'Chaguo za mahali data inapohifadhiwa', 'Muda maalum wa kuhifadhi na kuficha taarifa binafsi', 'Usaidizi maalum wa kuanza'],
   'Book a demo', 'Panga onyesho', '/demo', false, 3);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
-- Policies below call is_super_admin() for anonymous visitors too (returns false for them).
grant execute on function public.is_super_admin() to anon;

alter table public.ugc_assets enable row level security;
alter table public.testimonials enable row level security;
alter table public.pricing_settings enable row level security;
alter table public.pricing_tiers enable row level security;
alter table public.pricing_plans enable row level security;

create policy ugc_public_read on public.ugc_assets for select to anon, authenticated
  using ((published and consent_confirmed) or public.is_super_admin());
create policy ugc_admin_write on public.ugc_assets for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy testimonials_public_read on public.testimonials for select to anon, authenticated
  using ((published and consent_confirmed) or public.is_super_admin());
create policy testimonials_admin_write on public.testimonials for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy pricing_settings_read on public.pricing_settings for select to anon, authenticated using (true);
create policy pricing_settings_admin on public.pricing_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy pricing_tiers_read on public.pricing_tiers for select to anon, authenticated using (true);
create policy pricing_tiers_admin on public.pricing_tiers for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy pricing_plans_read on public.pricing_plans for select to anon, authenticated using (true);
create policy pricing_plans_admin on public.pricing_plans for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

grant select on public.ugc_assets, public.testimonials, public.pricing_settings,
  public.pricing_tiers, public.pricing_plans to anon;
-- anon must not see consent notes or internal fields
revoke select on public.ugc_assets from anon;
grant select (id, kind, title, person_name, person_role, company, video_source, playback_id,
  cloudflare_customer_code, storage_path, poster_path, captions_path, alt_text, width, height,
  blur_data_url, sort_order, published, consent_confirmed) on public.ugc_assets to anon;
revoke select on public.testimonials from anon;
grant select (id, quote, locale, person_name, person_role, company, photo_path, sort_order,
  published, consent_confirmed) on public.testimonials to anon;

-- ---------------------------------------------------------------------------
-- Storage: public `marketing` bucket, writable by super admins only
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketing', 'marketing', true, 200 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm', 'text/vtt'])
on conflict (id) do nothing;

create policy marketing_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'marketing' and public.is_super_admin());
create policy marketing_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'marketing' and public.is_super_admin());
create policy marketing_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'marketing' and public.is_super_admin());
