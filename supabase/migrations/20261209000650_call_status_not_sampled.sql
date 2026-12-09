-- Calls a connected phone system sends beyond the organization's audit limit.
-- Separate migration: a new enum value can't be used in the transaction that adds it.
alter type public.call_status add value if not exists 'not_sampled' after 'uploading';
