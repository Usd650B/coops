"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/calls/files";
import { activeMoment, TONE_DOT, type Moment } from "@/lib/calls/audit-view";
import {
  getCallAudioDownload,
  getCallAudioUrl,
} from "@/app/(app)/calls-actions";

const SEEK_EVENT = "coops:seek";
const PLAY_EVENT = "coops:play";

/** Asks the recording player to play from a moment in the call (milliseconds). */
export function seekTo(ms: number) {
  window.dispatchEvent(new CustomEvent<number>(SEEK_EVENT, { detail: ms }));
}

/** A time in the call that plays the recording from there. Plain text when it can't play. */
export function TimeLink({
  ms,
  playable,
  className,
}: {
  ms: number;
  playable: boolean;
  className?: string;
}) {
  const label = formatDuration(ms);
  if (!playable)
    return (
      <span className={cn("text-muted-foreground tabular-nums", className)}>
        {label}
      </span>
    );
  return (
    <button
      type="button"
      onClick={() => seekTo(ms)}
      className={cn(
        "text-brand-ink tabular-nums underline-offset-2 hover:underline",
        className,
      )}
      aria-label={`Play the recording from ${label}`}
    >
      {label}
    </button>
  );
}

export function PlayRecordingButton() {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={() => window.dispatchEvent(new Event(PLAY_EVENT))}
    >
      <Play /> Play recording
    </Button>
  );
}

export function DownloadRecordingButton({ callId }: { callId: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const res = await getCallAudioDownload(callId);
        setPending(false);
        if (!res.ok) toast.error(res.message);
        else window.location.assign(res.url);
      }}
    >
      <Download /> {pending ? "Preparing…" : "Download"}
    </Button>
  );
}

/**
 * The call recording with every timed result marked along it, and the list of those moments.
 * Results elsewhere on the page play from their time through seekTo. The recording's link is
 * fetched (and logged) on first play.
 */
export function RecordingPanel({
  callId,
  durationMs,
  initialMs,
  moments,
  available,
  unavailableReason,
}: {
  callId: string;
  durationMs: number | null;
  /** Where to start, from a link to a time in the call (?t=). */
  initialMs: number | null;
  moments: Moment[];
  available: boolean;
  unavailableReason: string;
}) {
  const root = useRef<HTMLElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(initialMs ?? 0);
  const [started, setStarted] = useState(initialMs != null);
  const [total, setTotal] = useState(durationMs ?? 0);
  const pending = useRef<{ ms: number | null; play: boolean }>({
    ms: initialMs,
    play: false,
  });

  const ensureSource = useCallback(async (): Promise<boolean> => {
    if (src) return true;
    setLoading(true);
    const res = await getCallAudioUrl(callId);
    setLoading(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    setSrc(res.url);
    return true;
  }, [callId, src]);

  useEffect(() => {
    const el = audio.current;
    if (!el || !src) return;
    el.src = src;
    const { ms, play } = pending.current;
    if (ms != null) el.currentTime = ms / 1000;
    pending.current = { ms: null, play: false };
    if (play) void el.play().catch(() => undefined);
  }, [src]);

  const seek = useCallback(
    async (ms: number, play: boolean) => {
      const el = audio.current;
      setNow(ms);
      setStarted(true);
      if (!el) return;
      if (!src) {
        // Moving the slider before playing doesn't load the recording yet.
        pending.current = { ms, play };
        if (play) await ensureSource();
        return;
      }
      el.currentTime = ms / 1000;
      if (play) void el.play().catch(() => undefined);
    },
    [ensureSource, src],
  );

  const toggle = useCallback(async () => {
    const el = audio.current;
    if (!el) return;
    setStarted(true);
    if (!src) {
      pending.current = { ms: pending.current.ms ?? now, play: true };
      await ensureSource();
      return;
    }
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, [ensureSource, now, src]);

  // Results elsewhere on the page ask to play from their time, or just to play.
  useEffect(() => {
    if (!available) return;
    const reveal = () => {
      const box = root.current?.getBoundingClientRect();
      if (box && (box.top < 0 || box.bottom > window.innerHeight))
        root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const onSeek = (e: Event) => {
      const ms = (e as CustomEvent<number>).detail;
      if (typeof ms !== "number" || !Number.isFinite(ms)) return;
      reveal();
      void seek(Math.max(0, ms), true);
    };
    const onPlay = () => {
      reveal();
      const el = audio.current;
      if (el && src && !el.paused) return;
      void toggle();
    };
    window.addEventListener(SEEK_EVENT, onSeek);
    window.addEventListener(PLAY_EVENT, onPlay);
    return () => {
      window.removeEventListener(SEEK_EVENT, onSeek);
      window.removeEventListener(PLAY_EVENT, onPlay);
    };
  }, [available, seek, src, toggle]);

  const current = started ? activeMoment(moments, now) : null;
  const length = Math.max(total, ...moments.map((m) => m.ms + 1000), 1);

  return (
    <section
      ref={root}
      aria-labelledby="recording-heading"
      className="bg-card grid min-w-0 gap-4 rounded-lg border p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="recording-heading" className="text-sm font-medium">
          Recording
        </h2>
        <span className="text-muted-foreground text-xs">
          {moments.length
            ? `${moments.length} timed ${moments.length === 1 ? "result" : "results"}`
            : "No results linked to a time"}
        </span>
      </div>

      {available ? (
        <div className="grid gap-2">
          <div className="flex items-center gap-3">
            <Button
              size="icon"
              onClick={toggle}
              disabled={loading}
              aria-label={playing ? "Pause" : "Play the recording"}
            >
              {playing ? <Pause /> : <Play />}
            </Button>
            <div
              className={cn(
                "relative min-w-0 flex-1",
                moments.length && "pt-1 pb-3",
              )}
            >
              <input
                type="range"
                aria-label="Position in the call"
                min={0}
                max={length}
                step={100}
                value={Math.min(now, length)}
                onChange={(e) => void seek(Number(e.target.value), playing)}
                className="accent-brand-ink block h-1.5 w-full"
              />
              {moments.length > 0 && (
                // Each timed result marked under the slider, at its place in the call.
                <div
                  className="pointer-events-none absolute inset-x-[7px] bottom-0 h-2"
                  aria-hidden="true"
                >
                  {moments.map((m) => (
                    <span
                      key={m.id}
                      className={cn(
                        "absolute top-0 h-2 w-[3px] -translate-x-1/2 rounded-full",
                        TONE_DOT[m.tone],
                        current?.id === m.id && "ring-foreground/50 ring-2",
                      )}
                      style={{
                        left: `${Math.min(100, (m.ms / length) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
            <span className="text-muted-foreground w-24 shrink-0 text-right text-xs tabular-nums">
              {formatDuration(now)} / {formatDuration(total || null)}
            </span>
          </div>
          <audio
            ref={audio}
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onTimeUpdate={(e) =>
              setNow(Math.round(e.currentTarget.currentTime * 1000))
            }
            onLoadedMetadata={(e) =>
              Number.isFinite(e.currentTarget.duration) &&
              setTotal(Math.round(e.currentTarget.duration * 1000))
            }
          />
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{unavailableReason}</p>
      )}

      {moments.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-muted-foreground text-xs font-medium">
            Moments in the call
          </h3>
          <ol className="-mx-1 grid max-h-[min(28rem,calc(100dvh-22rem))] gap-0.5 overflow-y-auto">
            {moments.map((m) => {
              const isCurrent = current?.id === m.id;
              const body = (
                <>
                  <span className="text-muted-foreground w-12 shrink-0 text-xs tabular-nums">
                    {formatDuration(m.ms)}
                  </span>
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      TONE_DOT[m.tone],
                    )}
                    aria-hidden="true"
                  />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-sm">{m.label}</span>
                    <span className="text-muted-foreground text-xs">
                      {m.kind === "compliance" ? "Compliance · " : ""}
                      {m.detail}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={m.id}>
                  {available ? (
                    <button
                      type="button"
                      onClick={() => void seek(m.ms, true)}
                      aria-current={isCurrent ? "true" : undefined}
                      aria-label={`${m.label}, ${m.detail}. Play from ${formatDuration(m.ms)}`}
                      className={cn(
                        "hover:bg-muted/60 flex w-full items-start gap-2.5 rounded-md px-1 py-1.5 text-left",
                        isCurrent && "bg-muted",
                      )}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="flex items-start gap-2.5 px-1 py-1.5">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
