"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/calls/files";
import { getCallAudioUrl } from "@/app/(app)/calls-actions";
import type { Segment } from "@/lib/providers/transcription/types";

const ROLE_LABEL = {
  agent: "Agent",
  customer: "Customer",
  unknown: "Speaker",
} as const;

/**
 * Audio player + transcript. The signed audio URL is fetched on first play (and logged),
 * not on page load. Clicking a turn seeks to it; the current turn is highlighted.
 */
export function TranscriptPlayer({
  callId,
  segments,
  audioAvailable,
  durationMs,
}: {
  callId: string;
  segments: Segment[];
  audioAvailable: boolean;
  durationMs: number | null;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [total, setTotal] = useState(durationMs ?? 0);
  const pendingSeek = useRef<number | null>(null);
  const activeRef = useRef<HTMLLIElement>(null);

  async function ensureSource(): Promise<boolean> {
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
  }

  useEffect(() => {
    const el = audio.current;
    if (!el || !src) return;
    el.src = src;
    if (pendingSeek.current != null)
      el.currentTime = pendingSeek.current / 1000;
    pendingSeek.current = null;
    void el.play().catch(() => undefined);
  }, [src]);

  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (!src) return void (await ensureSource());
    if (el.paused) void el.play();
    else el.pause();
  }

  async function seek(ms: number) {
    const el = audio.current;
    if (!audioAvailable || !el) return;
    if (!src) {
      pendingSeek.current = ms;
      await ensureSource();
      return;
    }
    el.currentTime = ms / 1000;
    void el.play();
  }

  // Score evidence links ask the player to jump to a moment (see score-panel.tsx).
  const seekRef = useRef(seek);
  useEffect(() => {
    seekRef.current = seek;
  });
  useEffect(() => {
    function onSeek(e: Event) {
      const ms = (e as CustomEvent<unknown>).detail;
      if (typeof ms !== "number") return;
      const idx = segments.findIndex((s) => ms >= s.start_ms && ms < s.end_ms);
      document
        .getElementById(`turn-${Math.max(0, idx)}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
      setNow(ms);
      void seekRef.current(ms);
    }
    window.addEventListener("coops:seek", onSeek);
    return () => window.removeEventListener("coops:seek", onSeek);
  }, [segments]);

  const activeIndex = segments.findIndex(
    (s) => now >= s.start_ms && now < s.end_ms,
  );

  useEffect(() => {
    if (playing)
      activeRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
  }, [activeIndex, playing]);

  return (
    <div className="grid gap-4">
      {audioAvailable ? (
        <div className="bg-card sticky top-0 z-10 flex items-center gap-3 rounded-xl border px-3 py-2.5">
          <Button
            size="icon"
            onClick={toggle}
            disabled={loading}
            aria-label={playing ? "Pause" : "Play call"}
          >
            {playing ? <Pause /> : <Play />}
          </Button>
          <input
            type="range"
            aria-label="Position in call"
            min={0}
            max={Math.max(total, 1)}
            value={now}
            onChange={(e) => seek(Number(e.target.value))}
            className="accent-brand-ink h-1.5 flex-1"
          />
          <span className="text-muted-foreground w-24 text-right text-xs tabular-nums">
            {formatDuration(now)} / {formatDuration(total || null)}
          </span>
          <audio
            ref={audio}
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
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
        <p className="text-muted-foreground bg-muted rounded-lg px-3 py-2 text-sm">
          The audio for this call has been deleted under your retention
          settings. The transcript is kept.
        </p>
      )}

      <ol className="grid gap-1" aria-label="Transcript">
        {segments.map((s, i) => {
          const active = i === activeIndex;
          return (
            <li
              key={`${s.start_ms}-${i}`}
              id={`turn-${i}`}
              ref={active ? activeRef : undefined}
            >
              <button
                type="button"
                onClick={() => seek(s.start_ms)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "grid w-full grid-cols-[88px_1fr] gap-3 rounded-lg px-3 py-2 text-left transition-colors",
                  active ? "bg-accent" : "hover:bg-muted/60",
                )}
              >
                <span className="grid content-start gap-0.5">
                  <span
                    className={cn(
                      "text-xs font-medium",
                      s.role === "agent"
                        ? "text-brand-ink"
                        : s.role === "customer"
                          ? "text-foreground"
                          : "text-muted-foreground",
                    )}
                  >
                    {ROLE_LABEL[s.role]}
                    {s.role === "unknown" && ` ${s.speaker}`}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {formatDuration(s.start_ms)}
                  </span>
                </span>
                <span
                  className={cn(
                    "text-sm leading-relaxed",
                    s.role === "agent" && "text-foreground",
                  )}
                >
                  {s.text}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
