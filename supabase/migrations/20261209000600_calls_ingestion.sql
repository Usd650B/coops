-- Coops — Phase 3: call ingestion & transcription.
-- agents, upload batches, calls, transcripts, custom vocabulary, job runs, private `calls` bucket.
--
-- Write paths:
--   * calls rows are created by the uploader (RLS-checked) in status 'uploading'; every later
--     status change comes from the server (service role) after it has authorised the caller,
--     or from background jobs.
--   * transcripts and job_runs are written by background jobs only.
--   * audio lives in the private `calls` bucket at {org_id}/{call_id}/{file}. There are no
--     storage policies for users: uploads use short-lived signed upload URLs and playback uses
--     signed download URLs, both minted by the server after checking access to the call row.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.call_channel as enum ('voice', 'chat', 'whatsapp');
create type public.call_status as enum (
  'uploading',     -- row created, file not yet confirmed in storage
  'queued',        -- file stored, waiting for the transcription job
  'transcribing',  -- submitted to the speech-to-text provider
  'transcribed',   -- transcript saved (grading starts here in Phase 4)
  'grading',
  'scored',
  'needs_review',
  'failed'
);

-- ---------------------------------------------------------------------------
-- Agents (the people whose calls are reviewed; may or may not have a Coops login)
-- ---------------------------------------------------------------------------
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 120),
  external_id text check (external_id is null or char_length(external_id) between 1 and 64),
  filename_pattern text check (filename_pattern is null or char_length(filename_pattern) between 2 and 64),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agents_org_idx on public.agents (org_id);
create unique index agents_org_external_unique on public.agents (org_id, lower(external_id)) where external_id is not null;
create unique index agents_org_user_unique on public.agents (org_id, user_id) where user_id is not null;
create trigger agents_updated_at before update on public.agents
  for each row execute function public.set_updated_at();

-- The agent row linked to the current user in an org (null if none).
create or replace function public.my_agent_id(p_org uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.agents a where a.org_id = p_org and a.user_id = auth.uid() limit 1;
$$;
revoke all on function public.my_agent_id(uuid) from public, anon;
grant execute on function public.my_agent_id(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Upload batches & calls
-- ---------------------------------------------------------------------------
create table public.upload_batches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  source text not null default 'web' check (source in ('web', 'api')),
  file_count integer not null default 0 check (file_count >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index upload_batches_org_idx on public.upload_batches (org_id, created_at desc);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  batch_id uuid references public.upload_batches (id) on delete set null,
  agent_id uuid references public.agents (id) on delete set null,
  channel public.call_channel not null default 'voice',
  direction text check (direction in ('inbound', 'outbound')),
  queue text check (queue is null or char_length(queue) <= 120),
  customer_ref text check (customer_ref is null or char_length(customer_ref) <= 120),
  occurred_at timestamptz,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  storage_path text,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_size bigint check (file_size is null or file_size >= 0),
  mime_type text,
  audio_channels smallint check (audio_channels is null or audio_channels between 1 and 8),
  status public.call_status not null default 'uploading',
  failure_reason text,
  transcription_job_id text,                  -- provider job id while transcribing
  languages text[] not null default '{}',
  billable boolean not null default false,
  uploaded_by uuid references auth.users (id) on delete set null,
  transcribed_at timestamptz,
  audio_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, file_sha256)                -- the same recording is never stored or billed twice
);
create index calls_org_created_idx on public.calls (org_id, created_at desc);
create index calls_org_status_idx on public.calls (org_id, status);
create index calls_org_agent_idx on public.calls (org_id, agent_id);
create index calls_batch_idx on public.calls (batch_id);
create trigger calls_updated_at before update on public.calls
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Transcripts (one per call; replaced if the call is re-transcribed)
-- ---------------------------------------------------------------------------
create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null unique references public.calls (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  provider text not null,
  provider_job_id text,
  model text,
  language_code text,
  text text not null default '',
  segments jsonb not null default '[]'::jsonb,    -- [{speaker, role, start_ms, end_ms, text, confidence, channel}]
  speaker_roles jsonb not null default '{}'::jsonb, -- {"A": "agent", "B": "customer"}
  words_count integer not null default 0,
  redacted boolean not null default false,
  warnings text[] not null default '{}',
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transcripts_org_idx on public.transcripts (org_id);
create trigger transcripts_updated_at before update on public.transcripts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Custom vocabulary (product names, local terms) sent to the provider as key terms
-- ---------------------------------------------------------------------------
create table public.custom_vocabulary (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  term text not null check (char_length(btrim(term)) between 2 and 60),
  category text check (category is null or char_length(category) <= 40),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index custom_vocabulary_org_term_unique on public.custom_vocabulary (org_id, lower(btrim(term)));

-- ---------------------------------------------------------------------------
-- Job runs (pipeline observability)
-- ---------------------------------------------------------------------------
create table public.job_runs (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations (id) on delete cascade,
  call_id uuid references public.calls (id) on delete cascade,
  stage text not null,
  status text not null check (status in ('started', 'succeeded', 'failed')),
  attempt integer not null default 1,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index job_runs_call_idx on public.job_runs (call_id, started_at desc);
create index job_runs_org_idx on public.job_runs (org_id, started_at desc);

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.agents enable row level security;
alter table public.upload_batches enable row level security;
alter table public.calls enable row level security;
alter table public.transcripts enable row level security;
alter table public.custom_vocabulary enable row level security;
alter table public.job_runs enable row level security;

-- agents: visible to every member; managed by owners, admins and QA leads.
create policy agents_select on public.agents for select to authenticated
  using (public.is_org_member(org_id));
create policy agents_insert on public.agents for insert to authenticated
  with check (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[]));
create policy agents_update on public.agents for update to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[]))
  with check (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[]));
create policy agents_delete on public.agents for delete to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[]));

-- upload_batches: uploaders create; everyone but agents can see.
create policy upload_batches_select on public.upload_batches for select to authenticated
  using (public.is_org_member(org_id) and public.org_role_of(org_id) <> 'agent');
create policy upload_batches_insert on public.upload_batches for insert to authenticated
  with check (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    and created_by = auth.uid()
  );

-- calls: agents see only their own calls; everyone else in the org sees all of them.
create policy calls_select on public.calls for select to authenticated
  using (
    public.is_org_member(org_id)
    and (public.org_role_of(org_id) <> 'agent' or agent_id = public.my_agent_id(org_id))
  );
create policy calls_insert on public.calls for insert to authenticated
  with check (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[])
    and uploaded_by = auth.uid()
    and status = 'uploading'
  );
create policy calls_update on public.calls for update to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]))
  with check (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead', 'supervisor']::public.org_role[]));
create policy calls_delete on public.calls for delete to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
-- Users may only write call metadata; status, storage, billing and provider columns are server-owned.
revoke insert, update on public.calls from authenticated;
grant insert (org_id, batch_id, agent_id, channel, direction, queue, customer_ref, occurred_at,
  original_filename, file_sha256, file_size, mime_type, audio_channels, uploaded_by) on public.calls to authenticated;
grant update (agent_id, channel, direction, queue, customer_ref, occurred_at) on public.calls to authenticated;

-- transcripts: readable exactly when the call is readable (the subquery is itself RLS-filtered).
create policy transcripts_select on public.transcripts for select to authenticated
  using (exists (select 1 from public.calls c where c.id = call_id));
revoke insert, update, delete on public.transcripts from authenticated;

-- custom_vocabulary: members read; owners, admins and QA leads manage.
create policy custom_vocabulary_select on public.custom_vocabulary for select to authenticated
  using (public.is_org_member(org_id));
create policy custom_vocabulary_insert on public.custom_vocabulary for insert to authenticated
  with check (
    public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[])
    and created_by = auth.uid()
  );
create policy custom_vocabulary_delete on public.custom_vocabulary for delete to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'qa_lead']::public.org_role[]));

-- job_runs: owners and admins can inspect; writes are service-role only.
create policy job_runs_select on public.job_runs for select to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']::public.org_role[]));
revoke insert, update, delete on public.job_runs from authenticated;

revoke all on public.agents, public.upload_batches, public.calls, public.transcripts,
  public.custom_vocabulary, public.job_runs from anon;

-- ---------------------------------------------------------------------------
-- Storage: private `calls` bucket. No user policies (signed URLs only).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('calls', 'calls', false, 200 * 1024 * 1024,
        array['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'audio/mp4',
              'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/opus', 'audio/webm', 'audio/flac',
              'audio/x-flac', 'audio/amr', 'audio/3gpp', 'audio/x-ms-wma', 'video/mp4'])
on conflict (id) do nothing;
