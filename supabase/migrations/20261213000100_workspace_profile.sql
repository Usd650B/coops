-- What a new customer tells us while setting up their workspace: team sizes, languages,
-- where recordings come from, how much they review today and what they want first.
-- Collected by /onboarding, editable in Settings > Company, listed for super admins in /admin.
-- Every column is optional: workspaces created before this have none of it.

alter table public.organizations
  add column agent_count integer check (agent_count is null or agent_count between 0 and 100000),
  add column qa_analyst_count integer check (qa_analyst_count is null or qa_analyst_count between 0 and 10000),
  add column supervisor_count integer check (supervisor_count is null or supervisor_count between 0 and 10000),
  add column call_languages text[] not null default '{}'
    check (call_languages <@ array['sw', 'en', 'sheng', 'fr', 'other']::text[]),
  add column call_source text
    check (call_source is null or call_source in ('upload', 'avaya', 'genesys', 'cisco', '3cx', 'asterisk', 'other')),
  add column qa_coverage text
    check (qa_coverage is null or qa_coverage in ('none', 'under_2', '2_to_5', '5_to_10', 'over_10')),
  add column primary_goal text
    check (primary_goal is null or primary_goal in ('compliance', 'customer_experience', 'coaching', 'sales', 'efficiency')),
  add column contact_role text check (contact_role is null or char_length(contact_role) <= 80),
  add column onboarded_at timestamptz;

comment on column public.organizations.qa_coverage is 'Share of calls the customer reviewed by hand before Coops.';
comment on column public.organizations.onboarded_at is 'When the creator finished the onboarding questions.';
