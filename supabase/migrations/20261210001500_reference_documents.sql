-- Company reference documents (policies, scripts, product sheets, QA guides). Their text is
-- given to the AI with the scorecard whenever a call is scored.

create table public.reference_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  file_name text not null check (char_length(file_name) between 1 and 255),
  file_type text not null check (file_type in ('pdf', 'docx', 'xlsx', 'csv', 'txt', 'md')),
  size_bytes integer not null check (size_bytes >= 0),
  content text not null,
  char_count integer not null check (char_count >= 0),
  active boolean not null default true,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reference_documents_org_idx on public.reference_documents (org_id, created_at desc);

alter table public.reference_documents enable row level security;

-- Members can read their organization's documents; changes go through the server.
create policy reference_documents_select on public.reference_documents for select to authenticated
  using (public.is_org_member(org_id));

revoke insert, update, delete on public.reference_documents from authenticated, anon;
