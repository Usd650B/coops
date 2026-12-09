import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireOrg, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { PageBody, PageHeader } from "@/components/app/page-header";
import { calibrationBasis } from "@/lib/reviews/calibration-data";
import { definitionSchema } from "@/lib/scorecards/definition";
import type { Segment } from "@/lib/providers/transcription/types";
import { ReviewForm } from "../../../calls/[callId]/review-form";
import { TranscriptPlayer } from "../../../calls/[callId]/transcript-player";

export const metadata = { title: "Calibration score" };

export default async function CalibrationScorePage({
  params,
}: {
  params: Promise<{ orgSlug: string; sessionId: string; callId: string }>;
}) {
  const { orgSlug, sessionId, callId } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!can(role, "reviews.score") || !uuid.test(sessionId) || !uuid.test(callId))
    notFound();
  const user = await requireUser();
  const admin = createAdminClient();
  const [{ data: session }, { data: me }, { data: link }, { data: mine }] =
    await Promise.all([
      admin
        .from("calibration_sessions")
        .select("id, name, status")
        .eq("id", sessionId)
        .eq("org_id", org.id)
        .maybeSingle(),
      admin
        .from("calibration_participants")
        .select("user_id")
        .eq("session_id", sessionId)
        .eq("user_id", user.id)
        .maybeSingle(),
      admin
        .from("calibration_calls")
        .select("call_id")
        .eq("session_id", sessionId)
        .eq("call_id", callId)
        .maybeSingle(),
      admin
        .from("evaluations")
        .select("score_pct")
        .eq("calibration_session_id", sessionId)
        .eq("call_id", callId)
        .eq("evaluator_id", user.id)
        .eq("kind", "calibration")
        .maybeSingle(),
    ]);
  if (!session || !me || !link) notFound();
  const sessionHref = `/app/${org.slug}/calibration/${sessionId}`;

  const supabase = await createClient();
  const [{ data: call }, { data: transcript }, basis] = await Promise.all([
    supabase
      .from("calls")
      .select("id, original_filename, storage_path, audio_deleted_at, duration_ms")
      .eq("id", callId)
      .maybeSingle(),
    supabase
      .from("transcripts")
      .select("segments")
      .eq("call_id", callId)
      .maybeSingle(),
    calibrationBasis(callId),
  ]);
  if (!call) notFound();
  const def = definitionSchema.safeParse(basis.version?.definition);
  const segments = (transcript?.segments ?? []) as unknown as Segment[];

  return (
    <>
      <PageHeader
        title={<span className="break-all">{call.original_filename}</span>}
        description={
          <Link
            href={sessionHref}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="size-3.5" /> {session.name}
          </Link>
        }
      />
      <PageBody className="grid max-w-4xl gap-6">
        {session.status !== "open" ? (
          <p className="text-muted-foreground text-sm">
            This session is closed.{" "}
            <Link href={sessionHref} className="underline underline-offset-2">
              See the results
            </Link>
            .
          </p>
        ) : !def.success || !basis.version ? (
          <p className="text-alert text-sm">
            This call&apos;s scorecard can&apos;t be read, so it can&apos;t be scored.
          </p>
        ) : (
          <>
            {mine && (
              <p className="text-muted-foreground text-sm">
                You scored this call {Number(mine.score_pct)}%. Saving again
                replaces that score.
              </p>
            )}
            <ReviewForm
              orgSlug={org.slug}
              callId={callId}
              target={{ kind: "calibration", sessionId, doneHref: sessionHref }}
              baseLabel="the AI"
              definition={def.data}
              passThreshold={Number(basis.version.pass_threshold)}
              base={[]}
              summary={null}
              disputes={[]}
            />
          </>
        )}
        <section aria-labelledby="t-heading" className="grid gap-3">
          <h2 id="t-heading" className="font-medium">
            Transcript
          </h2>
          {segments.length ? (
            <TranscriptPlayer
              callId={call.id}
              segments={segments}
              audioAvailable={Boolean(call.storage_path) && !call.audio_deleted_at}
              durationMs={call.duration_ms}
            />
          ) : (
            <p className="text-muted-foreground text-sm">No transcript.</p>
          )}
        </section>
      </PageBody>
    </>
  );
}
