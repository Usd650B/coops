"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { UgcVideo } from "@/lib/marketing/data";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

type HlsInstance = { destroy(): void; loadSource(src: string): void; attachMedia(el: HTMLVideoElement): void };

/**
 * Vertical (9:16) UGC clips. Poster first; the video source is only attached when the
 * card scrolls near the viewport, so it never competes with LCP. Muted autoplay while
 * visible, tap to unmute (only one clip plays with sound at a time), captions via VTT.
 */
export function UgcVideoWall({ videos, dict }: { videos: UgcVideo[]; dict: MarketingDict["ugc"] }) {
  const [soundOn, setSoundOn] = useState<string | null>(null);
  return (
    <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 md:grid-cols-3 lg:grid-cols-4">
      {videos.map((v, i) => (
        <li key={v.id} className={cn("w-[72vw] max-w-[300px] shrink-0 snap-center sm:w-auto sm:max-w-none", i % 2 === 1 && "sm:mt-10")}>
          <VideoCard video={v} dict={dict} soundOn={soundOn === v.id} onSound={(on) => setSoundOn(on ? v.id : null)} />
        </li>
      ))}
    </ul>
  );
}

function VideoCard({
  video,
  dict,
  soundOn,
  onSound,
}: {
  video: UgcVideo;
  dict: MarketingDict["ugc"];
  soundOn: boolean;
  onSound: (on: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [attached, setAttached] = useState(false);
  const [playing, setPlaying] = useState(false);
  const reduced = useRef(false);

  // Attach the source when near the viewport; play/pause with visibility.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let hls: HlsInstance | null = null;
    let loaded = false;

    const load = async () => {
      if (loaded) return;
      loaded = true;
      if (video.type === "hls" && !el.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: Hls } = await import("hls.js");
        if (Hls.isSupported()) {
          hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 10 }) as unknown as HlsInstance;
          hls.loadSource(video.src);
          hls.attachMedia(el);
        }
      } else if (el.getAttribute("src") !== video.src) {
        el.src = video.src;
      }
      setAttached(true);
    };

    if (!el.paused) setPlaying(true);

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          void load().then(() => {
            if (!reduced.current && entry.intersectionRatio >= 0.35) {
              el.play()
                .then(() => setPlaying(true))
                .catch(() => {});
            }
          });
        } else {
          el.pause();
        }
      },
      { threshold: [0, 0.35], rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      hls?.destroy();
    };
  }, [video.src, video.type]);

  useEffect(() => {
    const el = ref.current;
    if (el) el.muted = !soundOn;
    if (soundOn) el?.play().catch(() => {});
  }, [soundOn]);

  const togglePlay = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const who = [video.personName, video.personRole, video.company].filter(Boolean).join(" · ");

  return (
    <figure className="group bg-muted relative aspect-[9/16] overflow-hidden rounded-2xl border border-black/10 shadow-[0_24px_60px_-30px_rgba(11,15,26,.45)] dark:border-white/10">
      <video
        ref={ref}
        className="ugc-video size-full object-cover"
        poster={video.poster ?? undefined}
        muted
        playsInline
        loop
        preload="none"
        crossOrigin="anonymous"
        onPlay={() => setPlaying(true)}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-label={`${video.title}${who ? ` — ${who}` : ""}`}
      >
        {video.captions && <track kind="captions" src={video.captions} srcLang="en" label="Captions" default />}
      </video>
      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-20 text-white">
        <p className="text-sm leading-snug font-medium text-balance">{video.title}</p>
        {who && <p className="mt-1 text-xs text-white/80">{who}</p>}
      </figcaption>
      <div className="absolute top-3 right-3 flex gap-1.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!attached}
          className="grid size-8 place-items-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-white disabled:opacity-60"
          aria-label={playing ? dict.pause : dict.play}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onSound(!soundOn)}
          className="grid size-8 place-items-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-white"
          aria-label={soundOn ? dict.mute : dict.unmute}
          aria-pressed={soundOn}
        >
          {soundOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
        </button>
      </div>
    </figure>
  );
}
