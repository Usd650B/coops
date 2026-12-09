-- Phase 5 follow-up from the Supabase advisors: evaluate auth.uid() once per query in the
-- evaluations policy, and index the new foreign keys that pages look up by.
drop policy evaluations_select on public.evaluations;
create policy evaluations_select on public.evaluations for select to authenticated
  using (
    (kind <> 'calibration' and exists (select 1 from public.calls c where c.id = call_id))
    or (kind = 'calibration' and evaluator_id = (select auth.uid()))
  );

create index calls_final_evaluation_idx on public.calls (final_evaluation_id)
  where final_evaluation_id is not null;
create index calibration_calls_call_idx on public.calibration_calls (call_id);
create index calibration_participants_user_idx on public.calibration_participants (user_id);
create index review_queue_assigned_idx on public.review_queue_items (assigned_to)
  where assigned_to is not null;
create index evaluations_based_on_idx on public.evaluations (based_on_id)
  where based_on_id is not null;
