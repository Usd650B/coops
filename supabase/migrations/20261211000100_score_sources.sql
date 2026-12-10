-- Each AI verdict records the rule it applied and where that rule comes from (the scorecard or
-- a named reference document), so scores can be traced to the organization's own documents.
alter table public.criterion_scores
  add column if not exists source text,
  add column if not exists requirement text;

grant select (source, requirement) on public.criterion_scores to authenticated;
