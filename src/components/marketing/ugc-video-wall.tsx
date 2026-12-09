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
      } else {
        el.src = video.src;
      }
      setAttached(true);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          void load().then(() => {
            if (!reduced.current && entry.intersectionRatio >= 0.6) el.play().catch(() => {});
          });
        } else {
          el.pause();
        }
      },
      { threshold: [0, 0.6], rootMargin: "200px 0px" },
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
    <figure className="group bg-muted relative aspect-[9/16] overflow-hidden rounded-2xl">
      <video
        ref={ref}
        className="size-full object-cover"
        poster={video.poster ?? undefined}
        muted
        playsInline
        loop
        preload="none"
        crossOrigin="anonymous"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-label={`${video.title}${who ? ` — ${who}` : ""}`}
      >
        {video.captions && <track kind="captions" src={video.captions} srcLang="en" label="Captions" default />}
      </video>
      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-4 pt-16 text-white">
        <p className="text-sm font-medium">{video.title}</p>
        {who && <p className="text-xs text-white/75">{who}</p>}
      </figcaption>
      <div className="absolute top-3 right-3 flex gap-2">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!attached}
          className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur focus-visible:outline-white"
          aria-label={playing ? dict.pause : dict.play}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button
          type="button"
          onClick={() => onSound(!soundOn)}
          className="grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur focus-visible:outline-white"
          aria-label={soundOn ? dict.mute : dict.unmute}
          aria-pressed={soundOn}
        >
          {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
      </div>
    </figure>
  );
}
