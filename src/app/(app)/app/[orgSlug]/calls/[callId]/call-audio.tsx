"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/calls/files";
import { getCallAudioUrl } from "@/app/(app)/calls-actions";

/** Plays the call recording. The signed URL is fetched on first play (and logged). */
export function CallAudio({
  callId,
  durationMs,
}: {
  callId: string;
  durationMs: number | null;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [total, setTotal] = useState(durationMs ?? 0);
  const pendingSeek = useRef<number | null>(null);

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
    if (!el) return;
    setNow(ms);
    if (!src) {
      pendingSeek.current = ms;
      await ensureSource();
      return;
    }
    el.currentTime = ms / 1000;
  }

  return (
    <div className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2.5">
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
  );
}
