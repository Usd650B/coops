import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

/*
 * Two drawn, slowly moving pieces for the landing page, in place of photos and video.
 * Pure CSS animation (keyframes in globals.css); reduced motion leaves them still.
 */

const BARS = 64;
/** Waveform bar colour by position: a call that moves between languages. */
const barTone = (i: number) =>
  i < 24
    ? "bg-brand"
    : i < 42
      ? "bg-chart-4"
      : i < 54
        ? "bg-foreground/55"
        : "bg-brand";

/**
 * A call's waveform as a ring, turning slowly, with the languages it moves between
 * orbiting around it. The greeting in the middle switches between Swahili and English.
 */
export function LanguageOrbit({ dict }: { dict: MarketingDict["orbit"] }) {
  const orbits = [
    {
      inset: "4%",
      dur: "64s",
      reverse: false,
      dashed: true,
      chip: 0,
      dots: [120, 230],
    },
    {
      inset: "15%",
      dur: "46s",
      reverse: true,
      dashed: false,
      chip: 1,
      dots: [70, 200, 300],
    },
    {
      inset: "26%",
      dur: "34s",
      reverse: false,
      dashed: true,
      chip: 2,
      dots: [160],
    },
  ];
  const chipDot = ["bg-brand", "bg-foreground/55", "bg-chart-4"];
  const chipAngle = [20, 200, 300];

  return (
    <div
      aria-hidden="true"
      className="relative mx-auto aspect-square w-full max-w-[520px] select-none"
    >
      {orbits.map((o, k) => (
        <div
          key={k}
          className={cn(
            "absolute rounded-full border",
            o.dashed
              ? "border-dashed border-foreground/15"
              : "border-foreground/10",
          )}
          style={{ inset: o.inset }}
        />
      ))}

      {orbits.map((o, k) => (
        <div
          key={k}
          className="absolute"
          style={{
            inset: o.inset,
            animation: `art-orbit ${o.dur} linear infinite${o.reverse ? " reverse" : ""}`,
          }}
        >
          {o.dots.map((a) => (
            <div
              key={a}
              className="absolute inset-0"
              style={{ transform: `rotate(${a}deg)` }}
            >
              <span className="bg-foreground/25 absolute top-0 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" />
            </div>
          ))}
          <div
            className="absolute inset-0"
            style={{ transform: `rotate(${chipAngle[k]}deg)` }}
          >
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2">
              {/* Turn the chip back the other way so its label stays upright. */}
              <div
                style={{
                  transform: `rotate(${-chipAngle[k]!}deg)`,
                }}
              >
                <span
                  className="bg-card flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap shadow-[0_6px_16px_-8px_rgba(29,27,22,0.25)]"
                  style={{
                    animation: `art-orbit ${o.dur} linear infinite${o.reverse ? "" : " reverse"}`,
                  }}
                >
                  <span
                    className={cn("size-2 rounded-full", chipDot[o.chip])}
                  />
                  {dict.langs[o.chip]}
                </span>
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Waveform ring */}
      <div
        className="absolute"
        style={{ inset: "33%", animation: "art-orbit 90s linear infinite" }}
      >
        {Array.from({ length: BARS }, (_, i) => (
          <div
            key={i}
            className="absolute inset-0"
            style={{ transform: `rotate(${(i * 360) / BARS}deg)` }}
          >
            <span
              className={cn(
                "absolute top-0 left-1/2 h-[24%] w-[3px] -translate-x-1/2 origin-bottom rounded-full",
                barTone(i),
              )}
              style={{
                animation: `art-wave ${1.1 + (i % 5) * 0.17}s ease-in-out infinite`,
                animationDelay: `${-(i * 0.09).toFixed(2)}s`,
              }}
            />
          </div>
        ))}
      </div>

      {/* Greeting in the middle */}
      <div
        className="bg-card absolute grid place-items-center rounded-full border shadow-[0_12px_32px_-16px_rgba(29,27,22,0.3)]"
        style={{ inset: "41%" }}
      >
        <span
          className="col-start-1 row-start-1 font-serif text-[clamp(1rem,0.6rem+1.4vw,1.5rem)] tracking-[-0.02em]"
          style={{ animation: "art-fade-a 7s ease-in-out infinite" }}
        >
          {dict.greet[0]}
        </span>
        <span
          className="col-start-1 row-start-1 font-serif text-[clamp(1rem,0.6rem+1.4vw,1.5rem)] tracking-[-0.02em]"
          style={{ animation: "art-fade-b 7s ease-in-out infinite" }}
        >
          {dict.greet[1]}
        </span>
      </div>
    </div>
  );
}

const SWEEP = 9; // seconds per turn
/** Blips: angle clockwise from the top, distance from the centre (0–1), and outcome. */
const BLIPS: { a: number; r: number; kind: "pass" | "alert" | "review" }[] = [
  { a: 18, r: 0.72, kind: "pass" },
  { a: 47, r: 0.38, kind: "pass" },
  { a: 76, r: 0.84, kind: "alert" },
  { a: 104, r: 0.56, kind: "pass" },
  { a: 131, r: 0.27, kind: "pass" },
  { a: 152, r: 0.78, kind: "review" },
  { a: 183, r: 0.47, kind: "pass" },
  { a: 207, r: 0.88, kind: "pass" },
  { a: 236, r: 0.62, kind: "pass" },
  { a: 262, r: 0.33, kind: "alert" },
  { a: 289, r: 0.74, kind: "pass" },
  { a: 318, r: 0.52, kind: "pass" },
  { a: 341, r: 0.9, kind: "review" },
  { a: 5, r: 0.2, kind: "pass" },
];
const BLIP_TONE = {
  pass: "bg-pass",
  alert: "bg-alert",
  review: "bg-review",
} as const;

/**
 * A radar sweeping over the day's calls: each one lights up as the beam passes and settles
 * as met, missed or for review. Two misses carry the check and the second it happened.
 */
export function ScoreRadar({ dict }: { dict: MarketingDict["radar"] }) {
  let label = 0;
  return (
    <figure className="mx-auto w-full max-w-[520px]">
      <div
        aria-hidden="true"
        className="relative aspect-square w-full select-none"
      >
        {["0%", "12.5%", "25%", "37.5%"].map((inset) => (
          <div
            key={inset}
            className="border-foreground/12 absolute rounded-full border"
            style={{ inset }}
          />
        ))}
        <div className="bg-foreground/10 absolute inset-y-0 left-1/2 w-px" />
        <div className="bg-foreground/10 absolute inset-x-0 top-1/2 h-px" />

        <div
          className="absolute inset-0 rounded-full"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, color-mix(in oklab, var(--accent-brand) 8%, transparent) 40deg, color-mix(in oklab, var(--accent-brand) 38%, transparent) 89deg, var(--accent-brand) 90deg, transparent 90.6deg)",
            animation: `art-orbit ${SWEEP}s linear infinite`,
          }}
        />

        {BLIPS.map((b, i) => {
          const rad = (b.a * Math.PI) / 180;
          const left = 50 + 50 * b.r * Math.sin(rad);
          const top = 50 - 50 * b.r * Math.cos(rad);
          // The beam's bright edge sits 90° ahead of the sweep's start: light up as it passes.
          const delay = (((((b.a - 90) % 360) + 360) % 360) / 360) * SWEEP;
          const tag = b.kind === "alert" ? dict.misses[label++] : undefined;
          return (
            <div
              key={i}
              className="absolute"
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <span
                className={cn(
                  "absolute block size-2.5 rounded-full",
                  BLIP_TONE[b.kind],
                )}
                style={{
                  animation: `art-blip ${SWEEP}s ease-out infinite`,
                  animationDelay: `${delay.toFixed(2)}s`,
                }}
              />
              {tag && (
                <span
                  className={cn(
                    "bg-card text-foreground absolute top-0 -translate-y-1/2 rounded-md border px-2 py-1 text-xs whitespace-nowrap",
                    // Labels on the right half open leftwards, so they stay inside the circle.
                    left > 50 ? "right-3" : "left-3",
                  )}
                >
                  {tag}
                </span>
              )}
            </div>
          );
        })}
        <span className="bg-foreground absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" />
      </div>
      <figcaption className="text-muted-foreground mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        {(["pass", "review", "alert"] as const).map((k) => (
          <span key={k} className="flex items-center gap-2">
            <span
              className={cn("size-2 rounded-full", BLIP_TONE[k])}
              aria-hidden="true"
            />
            {dict.legend[k]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
