"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, CircleDot, FileSpreadsheet, FileText, Pause, Play, Target, X } from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

/**
 * Silent 9:16 product loops (code-drawn, so they stay sharp and weigh almost nothing).
 * One shared timer drives all clips; it runs only while the reel is on screen, can be
 * paused (WCAG 2.2.2), and reduced motion / no-JS shows each clip's finished frame.
 * Sample data only: these are product views, not customer recordings.
 */
const LAST = 9; // final frame
const HOLD = 3; // extra ticks to hold the final frame before looping
const TICK_MS = 1100;

export function ProductReel({ dict }: { dict: MarketingDict["reel"] }) {
  const [step, setStep] = useState(LAST);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (reduced || paused) return;
    let id = 0;
    let tick = LAST + HOLD; // first visible cycle restarts from frame 0
    const start = () => {
      if (id) return;
      id = window.setInterval(() => {
        tick = (tick + 1) % (LAST + 1 + HOLD);
        setStep(Math.min(tick, LAST));
      }, TICK_MS);
    };
    const stop = () => {
      window.clearInterval(id);
      id = 0;
    };
    const io = new IntersectionObserver(([e]) => (e?.isIntersecting ? start() : stop()), { threshold: 0.25 });
    if (ref.current) io.observe(ref.current);
    return () => {
      io.disconnect();
      stop();
    };
  }, [paused, reduced]);

  const clips = [TranscribeClip, ScoreClip, AlertClip, CoachClip, ReportClip];

  return (
    <div ref={ref}>
      <ul className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
        {dict.clips.map((c, i) => {
          const Clip = clips[i]!;
          return (
            <li key={c.title} className="w-[62vw] max-w-[260px] shrink-0 snap-start lg:w-auto lg:max-w-none">
              <figure>
                <div
                  className="dark bg-background text-foreground relative aspect-[9/16] overflow-hidden rounded-[26px] border border-white/10 shadow-[0_24px_60px_-28px_rgba(11,15,26,.55)]"
                  aria-hidden="true"
                >
                  <div className="flex items-center justify-between px-4 pt-4 pb-2">
                    <span className="font-mono text-[10px] tracking-[0.16em] text-white/50 uppercase">
                      0{i + 1} · {c.title}
                    </span>
                    <span className="flex gap-1">
                      <span className="size-1.5 rounded-full bg-white/25" />
                      <span className="size-1.5 rounded-full bg-white/25" />
                    </span>
                  </div>
                  <div className="absolute inset-x-0 top-10 bottom-0 px-3.5 pb-4">
                    <Clip step={step} />
                  </div>
                </div>
                <figcaption className="mt-3 text-sm">
                  <span className="font-medium">{c.title}.</span> <span className="text-muted-foreground">{c.caption}</span>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">{dict.note}</p>
        {!reduced && (
          <button
            type="button"
            onClick={() => {
              setPaused((p) => !p);
              setStep(LAST);
            }}
            aria-pressed={paused}
            className="text-muted-foreground hover:text-foreground inline-flex min-h-6 items-center gap-1.5 rounded-md px-2 py-1 text-xs"
          >
            {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
            {paused ? dict.play : dict.pause}
          </button>
        )}
      </div>
    </div>
  );
}

type ClipProps = { step: number };
const show = (on: boolean) => cn("transition-all duration-500", on ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0");

function TranscribeClip({ step }: ClipProps) {
  const lines = [
    { s: "A", lang: "sw", text: "Habari, karibu. Naitwa Neema." },
    { s: "C", lang: "en", text: "I want to transfer pesa to my brother." },
    { s: "A", lang: "sw", text: "Sawa. Naomba tarehe ya kuzaliwa." },
    { s: "C", lang: "sw", text: "Ni tarehe kumi na nne, March." },
    { s: "A", lang: "en", text: "Thank you — the fee is 1,500 shillings." },
    { s: "C", lang: "sw", text: "Sawa, endelea." },
  ];
  return (
    <div className="flex h-full flex-col gap-2 font-mono text-[10.5px] leading-snug">
      <div className="mb-1 flex gap-1.5">
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-white/70">2 speakers</span>
        <span className="rounded-full bg-[#D8F679]/15 px-2 py-0.5 text-[#e9fbb0]">sw 58% · en 42%</span>
      </div>
      {lines.map((l, i) => (
        <div key={i} className={cn("grid grid-cols-[1.1rem_1fr] gap-1.5 rounded-lg bg-white/[0.04] p-2", show(step >= i + 1))}>
          <span className={l.s === "A" ? "text-[#D8F679]" : "text-[#fdb022]"}>{l.s}</span>
          <span className="text-white/85">
            {l.text}
            <span className="ml-1.5 rounded bg-white/10 px-1 text-[9px] text-white/50 uppercase">{l.lang}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function ScoreClip({ step }: ClipProps) {
  const criteria: Array<{ label: string; state: "pass" | "fail" | "review" }> = [
    { label: "Greeting & name", state: "pass" },
    { label: "Identity verified", state: "pass" },
    { label: "Fee disclosed", state: "pass" },
    { label: "Recording notice", state: "fail" },
    { label: "Empathy", state: "review" },
  ];
  const resolved = Math.max(0, Math.min(criteria.length, step - 1));
  const pct = resolved / criteria.length;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex h-full flex-col">
      <div className="relative mx-auto my-3 size-28">
        <svg viewBox="0 0 80 80" className="size-full -rotate-90">
          <circle cx="40" cy="40" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="6" />
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke="#D8F679"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            className="transition-[stroke-dashoffset] duration-700"
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <span className="font-mono text-xl font-semibold text-white">
            {resolved}/{criteria.length}
          </span>
        </div>
      </div>
      <ul className="grid gap-1.5 text-[11px]">
        {criteria.map((k, i) => {
          const done = i < resolved;
          return (
            <li key={k.label} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-2">
              <span
                className={cn(
                  "grid size-4.5 shrink-0 place-items-center rounded-full transition-colors duration-500",
                  !done && "bg-white/10",
                  done && k.state === "pass" && "bg-[#47cd89] text-[#0B0F1A]",
                  done && k.state === "fail" && "bg-[#f97066] text-[#0B0F1A]",
                  done && k.state === "review" && "bg-[#fdb022] text-[#0B0F1A]",
                )}
              >
                {done && k.state === "pass" && <Check className="size-3" strokeWidth={3} />}
                {done && k.state === "fail" && <X className="size-3" strokeWidth={3} />}
                {done && k.state === "review" && <CircleDot className="size-3" strokeWidth={3} />}
              </span>
              <span className="text-white/85">{k.label}</span>
              <span className={cn("ml-auto font-mono text-[9.5px] text-white/45 transition-opacity", done ? "opacity-100" : "opacity-0")}>
                {["00:02", "00:31", "02:20", "—", "01:48"][i]}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const WAVE = Array.from({ length: 30 }, (_, i) => Math.round(25 + Math.abs(Math.sin(i * 0.8) * 45 + Math.sin(i * 2.1) * 25)));

function AlertClip({ step }: ClipProps) {
  const progress = Math.min(1, step / 6);
  const alert = step >= 6;
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-xl bg-white/[0.04] p-3">
        <div className="mb-2 flex justify-between font-mono text-[10px] text-white/50">
          <span>CALL-4821</span>
          <span>{alert ? "02:41" : `0${Math.floor((progress * 161) / 60)}:${String(Math.floor((progress * 161) % 60)).padStart(2, "0")}`}</span>
        </div>
        <div className="flex h-14 items-center gap-[2px]">
          {WAVE.map((h, i) => (
            <span
              key={i}
              className={cn("flex-1 rounded-full transition-colors duration-300", i / WAVE.length <= progress ? "bg-[#D8F679]" : "bg-white/15")}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
      <div className="grid gap-1.5 font-mono text-[10.5px] text-white/70">
        {["Greeting ✓", "Identity verified ✓", "Fee disclosed ✓"].map((t, i) => (
          <span key={t} className={cn("rounded-lg bg-white/[0.04] px-2.5 py-2", show(step >= i + 2))}>
            {t}
          </span>
        ))}
      </div>
      <div
        className={cn(
          "mt-auto rounded-xl border border-[#f97066]/40 bg-[#3a1513] p-3 transition-all duration-500",
          alert ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0",
        )}
      >
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#fda29b]">
          <AlertTriangle className="size-4" />
          Compliance alert
        </div>
        <p className="mt-1.5 text-[11px] text-white/75">Recording-consent notice not read.</p>
        <div className="mt-2.5 flex items-center justify-between">
          <span className="font-mono text-[10px] text-[#fda29b]">00:00 – 00:30</span>
          <span className="rounded bg-[#f97066] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#0B0F1A] uppercase">Auto-zero</span>
        </div>
      </div>
    </div>
  );
}

function CoachClip({ step }: ClipProps) {
  return (
    <div className="flex h-full flex-col gap-2.5 text-[11px]">
      <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2.5">
        <span className="grid size-8 place-items-center rounded-full bg-[#D8F679] text-[12px] font-semibold text-[#0B0F1A]">N</span>
        <div>
          <p className="font-medium text-white">Neema · Agent</p>
          <p className="font-mono text-[9.5px] text-white/50">Coaching card · this week</p>
        </div>
      </div>
      <div className={cn("rounded-xl bg-white/[0.04] p-2.5", show(step >= 1))}>
        <p className="font-mono text-[9.5px] text-[#fda29b]">CALL-4821 · 00:00–00:30</p>
        <p className="mt-1 text-white/80">“Habari, karibu. Naitwa Neema…” — recording notice skipped.</p>
      </div>
      <div className={cn("rounded-xl border border-[#D8F679]/35 bg-[#D8F679]/10 p-2.5", show(step >= 3))}>
        <p className="flex items-center gap-1.5 font-medium text-[#e9fbb0]">
          <Target className="size-3.5" /> Goal
        </p>
        <p className="mt-1 text-white/85">Read the recording notice in the first 15 seconds, in the caller’s language.</p>
      </div>
      <div className={cn("rounded-xl bg-white/[0.04] p-2.5", show(step >= 5))}>
        <p className="font-mono text-[9.5px] text-white/50">Practice line</p>
        <p className="mt-1 text-white/85">“Simu hii inarekodiwa kwa ajili ya ubora wa huduma.”</p>
      </div>
      <div className={cn("mt-auto flex items-center gap-2 rounded-xl bg-[#0f2e22] p-2.5 text-[#75e0a7]", show(step >= 7))}>
        <Check className="size-4" strokeWidth={3} /> Agent acknowledged
      </div>
    </div>
  );
}

const WEEKS = [62, 66, 71, 69, 76, 81];

function ReportClip({ step }: ClipProps) {
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-xl bg-white/[0.04] p-3">
        <p className="font-mono text-[9.5px] text-white/50 uppercase">Team score · 6 weeks</p>
        <div className="mt-3 flex h-32 items-end gap-2">
          {WEEKS.map((v, i) => (
            <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className={cn("font-mono text-[9px] text-white/60 transition-opacity duration-300", step >= i + 1 ? "opacity-100" : "opacity-0")}>{v}</span>
              <span
                className={cn("w-full origin-bottom rounded-t-md transition-transform duration-700", i === WEEKS.length - 1 ? "bg-[#D8F679]" : "bg-white/25")}
                style={{ height: `${v}%`, transform: `scaleY(${step >= i + 1 ? 1 : 0})` }}
              />
            </div>
          ))}
        </div>
        <p className="mt-2 font-mono text-[9px] text-white/40">Sample data</p>
      </div>
      <div className="grid gap-2 text-[11px]">
        <div className={cn("flex items-center gap-2 rounded-xl bg-white/[0.04] p-2.5 text-white/85", show(step >= 7))}>
          <FileText className="size-4 text-[#fda29b]" /> QA_Report_Nov.pdf
        </div>
        <div className={cn("flex items-center gap-2 rounded-xl bg-white/[0.04] p-2.5 text-white/85", show(step >= 8))}>
          <FileSpreadsheet className="size-4 text-[#75e0a7]" /> Scores_by_agent.xlsx
        </div>
      </div>
    </div>
  );
}
