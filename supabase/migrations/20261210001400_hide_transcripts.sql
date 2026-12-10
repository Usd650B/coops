-- Transcripts and the quotes the AI cites stay on the server: they feed scoring but are never
-- shown to users. Only the service role (the pipeline and the grader) can read them.

drop policy if exists transcripts_select on public.transcripts;
revoke select on public.transcripts from authenticated, anon;

-- criterion_scores: users read the verdict, points and reasoning, but not the evidence quote
-- or where in the call it was said.
revoke select on public.criterion_scores from authenticated, anon;
grant select (
  id, evaluation_id, org_id, criterion_key, score, max_score, verdict, reasoning,
  confidence, needs_review, ai_verdict
) on public.criterion_scores to authenticated;
