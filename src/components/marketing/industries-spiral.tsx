"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Building2,
  Check,
  HeartPulse,
  Landmark,
  Radio,
  Shield,
  Users,
  Zap,
} from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";
import { Eyebrow, Lead, SectionTitle, WRAP } from "./primitives";
import { Reveal } from "./reveal";

const ICONS = [Landmark, Radio, Shield, Zap, HeartPulse, Users, Building2];

/** Degrees between neighbouring cards on the helix. */
const TURN = 38;
/** Vertical rise between neighbouring cards, as a share of the card height. */
const RISE = 0.3;
/** Helix radius, as a multiple of the card width. */
const RADIUS = 1.35;
/** Spacing of the dotted trail, in cards. */
const TRAIL_STEP = 0.1;
/** Viewing distance for the cards, in px (matches the stage's CSS perspective). */
const PERSPECTIVE = 1900;
/** The workspace top bar is h-12. */
const TOP = 48;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => v * v * (3 - 2 * v);

/**
 * Scroll progress (0..1) → helix position (0..n-1). Each card rests in front for a
 * moment before the spiral turns on to the next one.
 */
function helixPosition(t: number, n: number) {
  const raw = t * (n - 1);
  const i = Math.min(n - 2, Math.floor(raw));
  const f = raw - i;
  return i + smooth(clamp((f - 0.25) / 0.5));
}

/**
 * Industries as a spiral gallery. On wide screens the sector cards sit on a helix around a
 * vertical axis; scrolling turns the helix so each sector swings round to the front while the
 * others recede up and down the spiral, and the left rail doubles as a table of contents.
 * Mobile, reduced motion and the server render get a plain grid, so phones never pay for it.
 */
export function IndustriesSpiral({
  dict,
}: {
  dict: MarketingDict["industries"];
}) {
  const n = dict.items.length;
  const ref = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLLIElement | null)[]>([]);
  const trail = useRef<(HTMLSpanElement | null)[]>([]);
  const bar = useRef<HTMLDivElement>(null);
  const [spiral, setSpiral] = useState(false);

  const [trailOffsets] = useState(() => {
    const out: number[] = [];
    const count = Math.round((n - 1 + 3) / TRAIL_STEP);
    for (let k = 0; k <= count; k++)
      out.push(+(-1.5 + k * TRAIL_STEP).toFixed(2));
    return out;
  });

  useEffect(() => {
    const mq = window.matchMedia(
      "(min-width: 1024px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)",
    );
    const update = () => setSpiral(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  /** Scroll position → progress 0..1 through the sticky span, and back. */
  const span = useCallback(() => {
    const el = ref.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { rect, length: rect.height - (window.innerHeight - TOP) };
  }, []);

  useEffect(() => {
    if (!spiral) return;
    let frame = 0;

    const render = () => {
      frame = 0;
      const s = span();
      const first = cards.current[0];
      if (!s || !first) return;
      const raw = s.length > 0 ? (TOP - s.rect.top) / s.length : 0;
      const t = clamp((raw - 0.03) / 0.94);
      const p = helixPosition(t, n);
      const w = first.offsetWidth;
      const h = first.offsetHeight;
      const R = w * RADIUS;
      const H = h * RISE;

      const place = (d: number, r: number) => {
        const a = (d * TURN * Math.PI) / 180;
        return { a, x: Math.sin(a) * r, y: d * H, z: (Math.cos(a) - 1) * r };
      };

      cards.current.forEach((el, i) => {
        if (!el) return;
        const d = i - p;
        const dist = Math.abs(d);
        const { a, x, y, z } = place(d, R);
        // Perspective in the card's own transform, projected from the stage centre (the
        // card's top-left, its transform origin), so depth doesn't depend on a shared 3D
        // rendering context, which browsers flatten differently.
        el.style.transform = `perspective(${PERSPECTIVE}px) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${a.toFixed(4)}rad) translate(-50%,-50%)`;
        el.style.opacity = clamp(1 - Math.max(0, dist - 0.08) * 0.34).toFixed(
          3,
        );
        el.style.zIndex = String(100 - Math.round(dist * 10));
        el.style.pointerEvents = dist < 0.5 ? "auto" : "none";
        el.dataset.front = dist < 0.5 ? "true" : "false";
      });

      trail.current.forEach((el, k) => {
        if (!el) return;
        const d = trailOffsets[k]! - p;
        const r = R * 1.08;
        const { x, y, z } = place(d, r);
        const facing = (z / r + 2) / 2; // 1 in front, 0 behind the axis
        const fade = clamp(2.6 - Math.abs(d) * 0.6);
        el.style.transform = `translate3d(-50%,-50%,0) translate3d(${x.toFixed(1)}px,${(y + h * 0.5 + 22).toFixed(1)}px,${z.toFixed(1)}px)`;
        el.style.opacity = (fade * (0.12 + 0.88 * facing)).toFixed(3);
      });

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
  }, [spiral, n, span, trailOffsets]);

  const header = (
    <>
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="industries-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
    </>
  );

  const card = (i: number, inSpiral: boolean) => {
    const ind = dict.items[i]!;
    const Icon = ICONS[i] ?? Building2;
    return (
      <article
        className={cn(
          "bg-card rounded-3xl border",
          inSpiral ? "p-7" : "h-full rounded-2xl p-6",
        )}
      >
        <span
          className={cn(
            "bg-brand text-brand-foreground grid shrink-0 place-items-center ring-1 ring-black/10",
            inSpiral ? "size-12 rounded-2xl" : "size-10 rounded-xl",
          )}
          aria-hidden="true"
        >
          <Icon className={inSpiral ? "size-6" : "size-5"} />
        </span>
        <h3
          className={cn(
            "mt-5 leading-tight",
            inSpiral ? "font-serif text-3xl" : "text-lg font-medium",
          )}
        >
          {ind.name}
        </h3>
        <ul
          className={cn("grid", inSpiral ? "mt-6 gap-2" : "mt-4 gap-2 text-sm")}
        >
          {ind.checks.map((c) => (
            <li
              key={c}
              className={cn(
                "flex items-start gap-3",
                inSpiral
                  ? "bg-muted/40 rounded-xl border px-3.5 py-3 text-sm"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-full",
                  inSpiral
                    ? "bg-pass/15 text-pass mt-px size-5"
                    : "bg-pass mt-2 size-1.5",
                )}
                aria-hidden="true"
              >
                {inSpiral && <Check className="size-3" strokeWidth={3} />}
              </span>
              {c}
            </li>
          ))}
        </ul>
      </article>
    );
  };

  return (
    <section
      id="industries"
      aria-labelledby="industries-title"
      className="relative scroll-mt-14"
    >
      {/* Mobile, short screens and reduced motion: a plain grid */}
      {!spiral && (
        <div className={cn(WRAP, "py-20 sm:py-28")}>
          {header}
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dict.items.map((ind, i) => (
              <Reveal as="li" key={ind.name} delay={(i % 4) * 70}>
                {card(i, false)}
              </Reveal>
            ))}
          </ul>
        </div>
      )}

      {/* Wide screens: the spiral gallery */}
      {spiral && (
        <div
          ref={ref}
          style={{ height: `${n * 62 + 60}vh` }}
          className="relative"
        >
          <div className="sticky top-12 flex h-[calc(100dvh-3rem)] flex-col overflow-hidden">
            {/* Heading sits in its own band, clear of the spiral */}
            <div className={cn(WRAP, "relative z-10 shrink-0 pt-10 pb-2")}>
              <div className="grid grid-cols-[1fr_minmax(280px,420px)] items-end gap-10">
                <div>
                  <Eyebrow>{dict.eyebrow}</Eyebrow>
                  <SectionTitle id="industries-title">
                    {dict.title}
                  </SectionTitle>
                </div>
                <p className="text-muted-foreground pb-1 text-pretty">
                  {dict.sub}
                </p>
              </div>
            </div>

            {/* Spiral stage: fills the rest; its edges fade instead of clipping */}
            <div className="relative min-h-0 flex-1 [mask-image:linear-gradient(to_bottom,transparent,black_14%,black_86%,transparent)]">
              <div className="absolute inset-0 [perspective:1900px] [perspective-origin:50%_45%]">
                <div className="absolute inset-0 [transform-style:preserve-3d]">
                  <div
                    className="from-brand-ink/0 via-brand-ink/20 to-brand-ink/0 absolute top-0 bottom-0 left-1/2 w-px bg-gradient-to-b"
                    aria-hidden="true"
                  />

                  {trailOffsets.map((f, k) => {
                    const bead =
                      Math.abs(f - Math.round(f)) < 0.001 &&
                      f >= 0 &&
                      f <= n - 1;
                    return (
                      <span
                        key={f}
                        ref={(el) => {
                          trail.current[k] = el;
                        }}
                        aria-hidden="true"
                        className={cn(
                          "absolute top-1/2 left-1/2 rounded-full will-change-transform",
                          bead
                            ? "bg-brand size-2.5 ring-1 ring-black/15"
                            : "bg-brand-ink size-1",
                        )}
                      />
                    );
                  })}

                  {/* Cards carry their own perspective (see render) and stack by
                      z-index, so they look the same in every browser and never cut
                      through each other. */}
                  <ul>
                    {dict.items.map((ind, i) => (
                      <li
                        key={ind.name}
                        ref={(el) => {
                          cards.current[i] = el;
                        }}
                        className="absolute top-1/2 left-1/2 w-[400px] origin-top-left [backface-visibility:hidden] will-change-transform"
                      >
                        {/* Soft shadow as a gradient: Firefox draws large blurred
                            box-shadows on 3D-transformed cards as dark bands. */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-6 top-1/2 -bottom-16 -z-10 bg-[radial-gradient(closest-side,rgba(11,15,26,.3),rgba(11,15,26,.12)_55%,transparent)]"
                        />
                        {card(i, true)}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Quiet progress line */}
            <div className={cn(WRAP, "shrink-0 pb-6")}>
              <div className="bg-muted mx-auto h-0.5 max-w-xs overflow-hidden rounded-full">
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
