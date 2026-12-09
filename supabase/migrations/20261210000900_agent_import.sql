-- Bulk agent import: from a spreadsheet or from a connected phone system.
-- platform_user_id is the agent's user id in Amazon Connect / Genesys Cloud, so a re-import
-- updates the same agent instead of adding a duplicate, and calls match on it exactly.

alter table public.agents
  add column platform_user_id text
    check (platform_user_id is null or char_length(platform_user_id) between 1 and 128),
  add column source text not null default 'manual'
    check (source in ('manual', 'spreadsheet', 'amazon_connect', 'genesys_cloud'));

create unique index agents_org_platform_unique
  on public.agents (org_id, lower(platform_user_id))
  where platform_user_id is not null;
