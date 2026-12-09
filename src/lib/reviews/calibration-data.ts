import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The scorecard version a call is calibrated on, and the AI's verdicts on it: the call's
 * latest AI score, else its final score's version.
 */
export async function calibrationBasis(callId: string) {
  const admin = createAdminClient();
  const { data: ai } = await admin
    .from("evaluations")
    .select("id, scorecard_version_id, transcript_id, score_pct")
    .eq("call_id", callId)
    .eq("kind", "ai")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: call } = ai
    ? { data: null }
    : await admin
        .from("calls")
        .select("final_evaluation_id")
        .eq("id", callId)
        .maybeSingle();
  const { data: fallback } = call?.final_evaluation_id
    ? await admin
        .from("evaluations")
        .select("id, scorecard_version_id, transcript_id")
        .eq("id", call.final_evaluation_id)
        .maybeSingle()
    : { data: null };
  const versionId = ai?.scorecard_version_id ?? fallback?.scorecard_version_id;
  const [{ data: version }, { data: aiScores }] = await Promise.all([
    versionId
      ? admin
          .from("scorecard_versions")
          .select("id, definition, pass_threshold")
          .eq("id", versionId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    ai
      ? admin
          .from("criterion_scores")
          .select("criterion_key, verdict")
          .eq("evaluation_id", ai.id)
      : Promise.resolve({ data: [] }),
  ]);
  return {
    version,
    aiScores: aiScores ?? [],
    aiPct: ai ? Number(ai.score_pct) : null,
    transcriptId: ai?.transcript_id ?? fallback?.transcript_id ?? null,
  };
}
