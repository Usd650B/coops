-- What a reference document is for: product and SOP documents (required for auditing) or one of
-- the optional call scripts. Existing documents become SOP documents, as they were used before.
alter table public.reference_documents
  add column if not exists category text not null default 'sop'
  check (category in ('sop', 'opening_script', 'closing_script', 'hold_procedure'));
