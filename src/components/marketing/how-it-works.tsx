"use client";

import { useEffect, useRef, useState } from "react";
import type { MarketingDict } from "@/i18n/marketing";
import { ScoreSnippet, TranscriptSnippet, UploadSnippet } from "./ui-snippets";
import { cn } from "@/lib/utils";
import { Eyebrow, SectionTitle, WRAP } from "./primitives";

const SCREENS = [UploadSnippet, TranscriptSnippet, ScoreSnippet];

/**
 * Desktop: a sticky, scroll-linked horizontal story (vertical scroll drives the track).
 * Mobile, reduced motion and the server render: a plain vertical list. The desktop story only
 * mounts after hydration on wide screens, so phones never pay for it.
 */
export function HowItWorks({ dict }: { dict: MarketingDict["how"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [story, setStory] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
    );
    const update = () => setStory(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!story) return;
    let frame = 0;
    const render = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const span = rect.height - (window.innerHeight - 48);
      const raw = span > 0 ? (48 - rect.top) / span : 0;
      const t = Math.min(1, Math.max(0, (raw - 0.05) / 0.9));
      if (track.current)
        track.current.style.transform = `translate3d(${-66.666 * t}%,0,0)`;
      if (bar.current) bar.current.style.transform = `scaleX(${t})`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    render();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [story]);

  const header = (
    <div className={WRAP}>
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="how-title">{dict.title}</SectionTitle>
    </div>
  );

  const card = (i: number) => {
    const step = dict.steps[i]!;
    const Screen = SCREENS[i]!;
    return (
      <article className="bg-card grid gap-8 rounded-3xl border p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <span className="text-brand-ink font-mono text-sm">0{i + 1} / 03</span>
          <h3 className="mt-3 font-serif text-[length:var(--text-h3)] leading-tight sm:text-4xl">
            {step.title}
          </h3>
          <p className="text-muted-foreground prose-measure mt-4 text-pretty">
            {step.body}
          </p>
        </div>
        <div
          className="bg-muted/40 rounded-2xl border p-4 sm:p-6"
          aria-hidden="true"
        >
          <Screen />
        </div>
      </article>
    );
  };

  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="relative scroll-mt-14"
    >
      {/* Mobile / reduced motion */}
      {!story && (
        <div className="py-20 sm:py-28">
          {header}
          <ol className={cn(WRAP, "mt-12 grid gap-6")}>
            {dict.steps.map((s, i) => (
              <li key={s.title}>{card(i)}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Desktop scroll story */}
      {story && (
        <div ref={ref} className="relative h-[300vh]">
          <div className="sticky top-12 flex h-[calc(100dvh-3rem)] flex-col justify-center gap-10 overflow-hidden py-12">
            {header}
            <ol ref={track} className="flex w-[300%] will-change-transform">
              {dict.steps.map((s, i) => (
                <li key={s.title} className="w-1/3 px-8">
                  <div className="mx-auto max-w-[1280px]">{card(i)}</div>
                </li>
              ))}
            </ol>
            <div className="mx-auto w-full max-w-[1280px] px-8">
              <div className="bg-muted h-1 overflow-hidden rounded-full">
                <div
                  ref={bar}
                  className="bg-brand-ink h-full origin-left"
                  style={{ transform: "scaleX(0)" }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
