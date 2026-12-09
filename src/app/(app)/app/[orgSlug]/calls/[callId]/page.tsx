import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CircleAlert,
  CircleDashed,
  Clock,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { requireOrg } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/orgs/roles";
import { formatBytes, formatDuration } from "@/lib/calls/files";
import { talkTime } from "@/lib/calls/segments";
import { PageBody, PageHeader } from "@/components/app/page-header";
import {
  AUDIT_REASON,
  CallStatusBadge,
  IN_PROGRESS,
  languageName,
  SOURCE_LABEL,
} from "@/components/app/call-status";
import { AutoRefresh } from "@/components/app/auto-refresh";
import {
  AgentSelect,
  AuditCallButton,
  DeleteCallButton,
  RetryCallButton,
  SwapSpeakersButton,
} from "../call-buttons";
import { TranscriptPlayer } from "./transcript-player";
import type { Segment } from "@/lib/providers/transcription/types";
import type { CallStatus } from "@/lib/supabase/database.types";

export const metadata = { title: "Call" };

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Nairobi",
});

export default async function CallPage({
  params,
}: {
  params: Promise<{ orgSlug: string; callId: string }>;
}) {
  const { orgSlug, callId } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!/^[0-9a-f-]{36}$/i.test(callId)) notFound();

  const supabase = await createClient();
  const { data: call } = await supabase
    .from("calls")
    .select("*, agent:agents(id, display_name)")
    .eq("id", callId)
    .eq("org_id", org.id)
    .maybeSingle();
  if (!call) notFound();

  const [{ data: transcript }, { data: agents }] = await Promise.all([
    supabase
      .from("transcripts")
      .select("segments, language_code, words_count, redacted, warnings, model")
      .eq("call_id", call.id)
      .maybeSingle(),
    can(role, "calls.upload")
      ? supabase
          .from("agents")
          .select("id, display_name")
          .eq("org_id", org.id)
          .eq("archived", false)
          .order("display_name")
      : Promise.resolve({ data: null }),
  ]);

  const status = call.status as CallStatus;
  const segments = (transcript?.segments ?? []) as unknown as Segment[];
  const talk = talkTime(segments);
  const talkTotal = talk.agent + talk.customer;
  const agentShare = talkTotal
    ? Math.round((talk.agent / talkTotal) * 100)
    : null;
  const agent = call.agent as unknown as {
    id: string;
    display_name: string;
  } | null;
  const listHref = `/app/${org.slug}/calls`;

  return (
    <>
      <AutoRefresh active={IN_PROGRESS.includes(status)} seconds={6} />
      <PageHeader
        title={<span className="break-all">{call.original_filename}</span>}
        description={
          <Link
            href={listHref}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
          >
            <ArrowLeft className="size-3.5" /> All calls
          </Link>
        }
        actions={
          <>
            <CallStatusBadge status={status} />
            {can(role, "org.manage") && (
              <DeleteCallButton callId={call.id} listHref={listHref} />
            )}
          </>
        }
      />
      <PageBody className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <section
          aria-labelledby="transcript-heading"
          className="order-2 grid content-start gap-4 lg:order-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="transcript-heading" className="font-medium">
              Transcript
            </h2>
            {transcript && can(role, "reviews.score") && (
              <SwapSpeakersButton callId={call.id} />
            )}
          </div>

          {status === "failed" ? (
            <div className="bg-alert-soft text-alert grid gap-3 rounded-xl p-4 text-sm">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {call.failure_reason ?? "This call couldn't be processed."}
                </span>
              </p>
              {can(role, "calls.upload") &&
                !call.audio_deleted_at &&
                (call.storage_path || call.source !== "upload") && (
                  <div>
                    <RetryCallButton callId={call.id} />
                  </div>
                )}
            </div>
          ) : status === "not_sampled" ? (
            <NotAuditedNotice
              reason={call.audit_reason}
              expiresAt={call.audio_expires_at}
              audioGone={Boolean(call.audio_deleted_at)}
              canAudit={can(role, "calls.upload")}
              callId={call.id}
            />
          ) : !transcript ? (
            <div className="bg-card text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed p-6 text-sm">
              {status === "queued" ? (
                <Clock className="size-4" />
              ) : (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              )}
              {status === "queued"
                ? "Waiting to be transcribed. This page updates on its own."
                : "Transcribing. Most calls are ready within a few minutes; this page updates on its own."}
            </div>
          ) : (
            <>
              {transcript.warnings.length > 0 && (
                <ul className="bg-review-soft text-review grid gap-1 rounded-lg px-3 py-2 text-sm">
                  {transcript.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <TranscriptPlayer
                callId={call.id}
                segments={segments}
                audioAvailable={
                  Boolean(call.storage_path) && !call.audio_deleted_at
                }
                durationMs={call.duration_ms}
              />
            </>
          )}
        </section>

        <aside className="order-1 grid content-start gap-5 text-sm lg:order-2">
          <dl className="bg-card grid gap-3 rounded-xl border p-4">
            <Item label="Agent">
              {agents ? (
                <AgentSelect
                  callId={call.id}
                  agentId={agent?.id ?? null}
                  agents={agents}
                />
              ) : (
                (agent?.display_name ?? "Unassigned")
              )}
            </Item>
            <Item label="Call time">
              {call.occurred_at
                ? dateFmt.format(new Date(call.occurred_at))
                : "—"}
            </Item>
            <Item label="Length">{formatDuration(call.duration_ms)}</Item>
            <Item label="Direction">
              {call.direction
                ? call.direction === "inbound"
                  ? "Inbound"
                  : "Outbound"
                : "—"}
            </Item>
            <Item label="Language">
              {transcript?.language_code
                ? languageName(transcript.language_code)
                : "—"}
            </Item>
            {agentShare !== null && (
              <Item label="Talk time">
                <span className="grid gap-1.5">
                  <span
                    className="bg-muted flex h-1.5 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    <span
                      className="bg-brand-ink h-full"
                      style={{ width: `${agentShare}%` }}
                    />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    Agent {agentShare}% · Customer {100 - agentShare}%
                  </span>
                </span>
              </Item>
            )}
          </dl>
          <dl className="text-muted-foreground grid gap-2 px-1 text-xs">
            <Item label={call.source === "upload" ? "Uploaded" : "Received"}>
              {dateFmt.format(new Date(call.created_at))}
            </Item>
            <Item label="Source">
              {SOURCE_LABEL[call.source] ?? call.source}
              {call.external_ref ? ` · ${call.external_ref}` : ""}
            </Item>
            {call.audit_reason && call.audited && (
              <Item label="Audited">
                {AUDIT_REASON[call.audit_reason] ?? call.audit_reason}
              </Item>
            )}
            {call.queue && <Item label="Queue">{call.queue}</Item>}
            <Item label="File">
              {call.file_size ? formatBytes(call.file_size) : "—"}
              {call.audio_channels
                ? ` · ${call.audio_channels === 1 ? "mono" : `${call.audio_channels} channels`}`
                : ""}
            </Item>
            {transcript && (
              <Item label="Transcript">
                {transcript.words_count.toLocaleString("en")} words
                {transcript.redacted && (
                  <span className="text-pass ml-1 inline-flex items-center gap-1">
                    <ShieldCheck className="size-3" /> personal details redacted
                  </span>
                )}
              </Item>
            )}
          </dl>
        </aside>
      </PageBody>
    </>
  );
}

function NotAuditedNotice({
  reason,
  expiresAt,
  audioGone,
  canAudit,
  callId,
}: {
  reason: string | null;
  expiresAt: string | null;
  audioGone: boolean;
  canAudit: boolean;
  callId: string;
}) {
  const expired =
    audioGone || (expiresAt ? Date.parse(expiresAt) < Date.now() : false);
  return (
    <div className="bg-card grid gap-3 rounded-xl border border-dashed p-5 text-sm">
      <p className="flex items-start gap-2">
        <CircleDashed className="text-muted-foreground mt-0.5 size-4 shrink-0" />
        <span>
          <span className="font-medium">Not audited.</span>{" "}
          <span className="text-muted-foreground">
            {reason ? `${AUDIT_REASON[reason] ?? reason}. ` : ""}
            {expired
              ? "Its audio was kept for 7 days and has been removed."
              : expiresAt
                ? `Its audio is kept until ${dateFmt.format(new Date(expiresAt))}, so you can still audit it.`
                : "You can still audit it."}
          </span>
        </span>
      </p>
      {canAudit && !expired && (
        <div>
          <AuditCallButton callId={callId} />
        </div>
      )}
    </div>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[88px_1fr] items-center gap-2">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
