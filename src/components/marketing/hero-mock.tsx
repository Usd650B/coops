"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CircleDot, X } from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

type MockDict = MarketingDict["mock"];
type CState = "pending" | "pass" | "fail" | "review";

/** Illustrative product animation. Sample dialogue only — no real customer data. */
const BARS = Array.from({ length: 64 }, (_, i) => Math.round(18 + Math.abs(Math.sin(i * 0.9) * 46 + Math.sin(i * 2.3) * 22)));
const LINE_MS = 1900;
const FINAL_CRITERIA: CState[] = ["pass", "pass", "fail", "pass", "review"];
// After which transcript line (0-based) each criterion resolves; consent resolves at the end.
const RESOLVE_AT = [0, 3, 5, 4, 5];
const TOTAL_STEPS = 7; // 5 lines + verdict + hold

export function HeroMock({ dict }: { dict: MockDict }) {
  const [step, setStep] = useState(TOTAL_STEPS - 1); // SSR / reduced motion: final state
  const [typed, setTyped] = useState<number | null>(null);
  const [animating, setAnimating] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timers: number[] = [];
    let visible = false;
    const clear = () => {
      timers.forEach(clearTimeout);
      timers = [];
    };
    const cycle = () => {
      clear();
      setAnimating(true);
      setStep(-1);
      for (let s = 0; s < TOTAL_STEPS; s++) {
        timers.push(window.setTimeout(() => setStep(s), 400 + s * LINE_MS));
      }
      timers.push(window.setTimeout(() => visible && cycle(), 400 + TOTAL_STEPS * LINE_MS + 2600));
    };
    // Show the finished frame first; start animating once the page has settled, so the
    // animation never competes with first paint and hydration.
    let ready = false;
    let startTimer = 0;
    const io = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = !!e?.isIntersecting;
      if (visible && !was && ready) cycle();
      if (!visible) clear();
    });
    const arm = () => {
      startTimer = window.setTimeout(() => {
        ready = true;
        if (visible) cycle();
      }, 2500);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    if (root.current) io.observe(root.current);
    return () => {
      io.disconnect();
      clear();
      clearTimeout(startTimer);
      window.removeEventListener("load", arm);
    };
  }, []);

  // Typewriter for the newest line.
  const lines = dict.lines;
  useEffect(() => {
    if (!animating || step < 0 || step >= lines.length) {
      setTyped(null);
      return;
    }
    const full = lines[step]!.text.length;
    let n = 0;
    setTyped(0);
    const id = window.setInterval(() => {
      n += 4;
      setTyped(Math.min(n, full));
      if (n >= full) window.clearInterval(id);
    }, 45);
    return () => window.clearInterval(id);
  }, [step, animating, lines]);

  const shownLines = lines.slice(0, Math.max(0, Math.min(step + 1, lines.length)));
  const verdict = step >= lines.length;
  const criteria: CState[] = FINAL_CRITERIA.map((s, i) => (step >= RESOLVE_AT[i]! ? s : "pending"));
  const progress = Math.min(1, (step + 1) / (lines.length + 1));

  return (
    <div ref={root} className="relative mx-auto w-full max-w-[560px]" aria-label="Illustration of Coops scoring a call" role="img">
      <div className="bg-card relative overflow-hidden rounded-2xl border shadow-[0_30px_80px_-30px_rgba(11,15,26,.35)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">Inbound · Retail banking</p>
            <p className="text-muted-foreground font-mono text-[11px]">CALL-4821 · 02:41 · sw/en</p>
          </div>
          <span className="bg-brand text-brand-foreground inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
            <span className="relative flex size-2">
              <span className="bg-brand-foreground absolute inline-flex size-full animate-ping rounded-full opacity-40 motion-reduce:hidden" />
              <span className="bg-brand-foreground relative inline-flex size-2 rounded-full" />
            </span>
            {dict.live}
          </span>
        </div>

        {/* Waveform */}
        <div className="px-4 pt-4 sm:px-5">
          <div className="relative flex h-12 items-center gap-[2px]" aria-hidden="true">
            {BARS.map((h, i) => (
              <span
                key={i}
                className={cn(
                  "flex-1 rounded-full transition-colors duration-500",
                  i / BARS.length <= progress ? "bg-brand-ink" : "bg-muted-foreground/25",
                )}
                style={{ height: `${h}%` }}
              />
            ))}
            {/* Full-width layer translated by its own width: transform-only, no layout per frame. */}
            <span
              className="pointer-events-none absolute inset-0 transition-transform duration-[1900ms] ease-linear will-change-transform"
              style={{ transform: `translateX(${progress * 100}%)` }}
            >
              <span className="bg-foreground absolute top-0 bottom-0 left-0 w-px" />
            </span>
          </div>
        </div>

        {/* Transcript */}
        <ol className="grid min-h-[236px] content-start gap-2.5 px-4 py-4 font-mono text-[12px] leading-snug sm:px-5 sm:text-[12.5px]">
          {shownLines.map((l, i) => {
            const isTyping = animating && i === step && typed !== null;
            const text = isTyping ? l.text.slice(0, typed!) : l.text;
            return (
              <li key={l.t} className="grid grid-cols-[2.75rem_1fr] gap-2 sm:grid-cols-[3rem_4.25rem_1fr]">
                <span className="text-muted-foreground">{l.t}</span>
                <span className={cn("hidden sm:inline", l.who === "agent" ? "text-brand-ink" : "text-review")}>
                  {l.who === "agent" ? dict.agent : dict.caller}
                </span>
                <span className="text-foreground/90">
                  <span className={cn("sm:hidden", l.who === "agent" ? "text-brand-ink" : "text-review")}>
                    {l.who === "agent" ? dict.agent : dict.caller}:{" "}
                  </span>
                  {text}
                  {isTyping && typed! < l.text.length && <span className="bg-foreground/70 ml-0.5 inline-block h-3.5 w-1.5 animate-pulse align-middle" />}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Scorecard */}
        <div className="bg-muted/50 grid gap-4 border-t px-4 py-4 sm:grid-cols-[1fr_auto] sm:px-5">
          <ul className="grid gap-1.5">
            {dict.criteria.map((label, i) => (
              <Criterion key={label} label={label} state={criteria[i]!} />
            ))}
          </ul>
          <div className="flex items-end justify-between gap-3 sm:flex-col sm:items-end sm:justify-end">
            <p className="text-muted-foreground text-xs">{dict.score}</p>
            <p className="font-mono text-3xl font-semibold tabular-nums">
              {verdict ? (
                <span className="text-alert">0</span>
              ) : (
                <span>{Math.round(Math.max(0, step + 1) * 17)}</span>
              )}
              <span className="text-muted-foreground text-base font-normal">/100</span>
            </p>
            <p className={cn("text-alert font-mono text-[11px] uppercase transition-opacity", verdict ? "opacity-100" : "opacity-0")}>Auto-zero</p>
          </div>
        </div>
      </div>

      {/* Alert toast */}
      <div
        className={cn(
          // In flow (space always reserved → no layout shift), tucked just under the card's edge.
          "border-alert/30 bg-card relative z-10 mx-4 -mt-3 flex items-start gap-3 rounded-xl border p-3.5 shadow-lg transition-all duration-500 sm:mr-6 sm:ml-auto sm:w-[320px]",
          verdict ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
        )}
      >
        <span className="bg-alert-soft text-alert grid size-8 shrink-0 place-items-center rounded-lg">
          <AlertTriangle className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium">{dict.alert}</p>
          <p className="text-muted-foreground">{dict.alertText}</p>
          <p className="text-alert mt-1 font-mono text-[11px]">00:00 – 00:30</p>
        </div>
      </div>
    </div>
  );
}

function Criterion({ label, state }: { label: string; state: CState }) {
  const icon = {
    pending: <CircleDot className="text-muted-foreground/50 size-3.5" />,
    pass: <Check className="size-3.5" />,
    fail: <X className="size-3.5" />,
    review: <span className="text-[10px] font-bold">?</span>,
  }[state];
  return (
    <li className="flex items-center gap-2.5 text-[13px]">
      <span
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-full transition-all duration-300",
          state === "pending" && "bg-transparent",
          state === "pass" && "bg-pass text-white",
          state === "fail" && "bg-alert text-white",
          state === "review" && "bg-review text-white",
          state !== "pending" && "scale-100",
        )}
      >
        {icon}
      </span>
      <span className={cn(state === "pending" ? "text-muted-foreground" : "text-foreground")}>{label}</span>
    </li>
  );
}
