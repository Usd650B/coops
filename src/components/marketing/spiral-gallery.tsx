"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Eyebrow, SectionTitle, WRAP } from "./primitives";

/** Degrees between neighbouring cards on the helix. */
const TURN = 38;
/** Vertical rise between neighbouring cards, as a share of the card height. */
const RISE = 0.3;
/** Helix radius, as a multiple of the card width. */
const RADIUS = 1.35;
/** Spacing of the dotted trail, in cards. */
const TRAIL_STEP = 0.1;
/** Viewing distance for the cards, in px. */
const PERSPECTIVE = 1900;
/** Share of the stage height the front card may take before cards are scaled down. */
const FIT = 0.78;
/** The workspace top bar is h-12. */
const TOP = 48;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (v: number) => v * v * (3 - 2 * v);

/**
 * Scroll progress (0..1) → helix position (0..n-1). Each card rests in front for a
 * moment before the spiral turns on to the next one.
 */
function helixPosition(t: number, n: number) {
  if (n < 2) return 0;
  const raw = t * (n - 1);
  const i = Math.min(n - 2, Math.floor(raw));
  const f = raw - i;
  return i + smooth(clamp((f - 0.25) / 0.5));
}

/**
 * A scroll-driven spiral gallery. On wide screens the cards sit on a helix around a vertical
 * axis; scrolling turns the helix so each card swings round to the front while the others
 * recede up and down the spiral. Mobile, short screens, reduced motion and the server render
 * get `fallback` instead, so phones never pay for it.
 *
 * Each card carries its own perspective() and the cards stack by z-index rather than sharing a
 * 3D rendering context, so Chrome, Firefox and Safari draw it the same way.
 */
export function SpiralGallery({
  id,
  titleId,
  eyebrow,
  title,
  sub,
  count,
  itemKey,
  renderCard,
  fallback,
  ordered = false,
  cardWidth = 400,
}: {
  id: string;
  titleId: string;
  eyebrow: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  count: number;
  itemKey: (i: number) => string;
  renderCard: (i: number) => ReactNode;
  /** Shown instead of the spiral; include the section heading (with `titleId`). */
  fallback: ReactNode;
  /** Render the cards as an ordered list (steps) rather than a plain list. */
  ordered?: boolean;
  /** Card width in px. */
  cardWidth?: number;
}) {
  const n = count;
  const ref = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLLIElement | null)[]>([]);
  const trail = useRef<(HTMLSpanElement | null)[]>([]);
  const bar = useRef<HTMLDivElement>(null);
  const [spiral, setSpiral] = useState(false);

  const [trailOffsets] = useState(() => {
    const out: number[] = [];
    const steps = Math.round((n - 1 + 3) / TRAIL_STEP);
    for (let k = 0; k <= steps; k++)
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
      // Shrink the cards on shorter screens so the front one always fits the stage.
      const stage =
        (first.offsetParent as HTMLElement | null)?.clientHeight ?? 0;
      const tallest = Math.max(
        ...cards.current.map((c) => c?.offsetHeight ?? 0),
      );
      const k = stage > 0 ? clamp((stage * FIT) / tallest, 0.6, 1) : 1;
      const w = first.offsetWidth * k;
      const h = tallest * k;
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
        // card's top-left, its transform origin).
        el.style.transform = `perspective(${PERSPECTIVE}px) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${a.toFixed(4)}rad) scale(${k.toFixed(3)}) translate(-50%,-50%)`;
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

  const List = ordered ? "ol" : "ul";

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className="relative scroll-mt-14"
    >
      {!spiral && fallback}

      {spiral && (
        <div
          ref={ref}
          style={{ height: `${n * 62 + 60}vh` }}
          className="relative"
        >
          <div className="sticky top-12 flex h-[calc(100dvh-3rem)] flex-col overflow-hidden">
            {/* Heading sits in its own band, clear of the spiral */}
            <div className={cn(WRAP, "relative z-10 shrink-0 pt-10 pb-2")}>
              <div
                className={cn(
                  "grid items-end gap-10",
                  sub && "grid-cols-[1fr_minmax(280px,420px)]",
                )}
              >
                <div>
                  <Eyebrow>{eyebrow}</Eyebrow>
                  <SectionTitle id={titleId}>{title}</SectionTitle>
                </div>
                {sub && (
                  <p className="text-muted-foreground pb-1 text-pretty">
                    {sub}
                  </p>
                )}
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
                  <List>
                    {Array.from({ length: n }, (_, i) => (
                      <li
                        key={itemKey(i)}
                        ref={(el) => {
                          cards.current[i] = el;
                        }}
                        style={{ width: cardWidth }}
                        className="absolute top-1/2 left-1/2 origin-top-left [backface-visibility:hidden] will-change-transform"
                      >
                        {/* Soft shadow as a gradient: Firefox draws large blurred
                            box-shadows on 3D-transformed cards as dark bands. */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-6 top-1/2 -bottom-16 -z-10 bg-[radial-gradient(closest-side,rgba(11,15,26,.3),rgba(11,15,26,.12)_55%,transparent)]"
                        />
                        {renderCard(i)}
                      </li>
                    ))}
                  </List>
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
