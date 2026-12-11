-- Which compliance rules a scorecard checks. Empty means every active rule of the organization.
alter table public.scorecards
  add column compliance_rule_ids uuid[] not null default '{}';

-- A version's effective date. A version published "for every call" is in effect whenever the
-- call was made, so the newest one scores every new audit; one published for calls made on or
-- after a date waits for those calls. The epoch stands for "every call". Versions published
-- before effective dates existed were meant for every call.
alter table public.scorecard_versions alter column effective_from set default 'epoch';
update public.scorecard_versions set effective_from = 'epoch' where effective_from = created_at;
