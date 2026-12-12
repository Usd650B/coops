"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Quote, ThumbsUp, Target, X } from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";

type Lang = "sw" | "en" | "mix";
type Line = { who: "agent" | "caller"; t: number; lang: Lang; text: string };

/** A sample call at a fictional bank ("Benki ya Mfano": Example Bank). Not a customer recording. */
const LINES: Line[] = [
  {
    who: "agent",
    t: 2,
    lang: "sw",
    text: "Habari, karibu Benki ya Mfano. Naitwa Neema, nikusaidie vipi?",
  },
  {
    who: "caller",
    t: 7,
    lang: "mix",
    text: "Habari Neema. Nimetuma pesa kwa M-Pesa lakini haijaingia kwenye account yangu.",
  },
  {
    who: "agent",
    t: 15,
    lang: "mix",
    text: "Pole sana kwa usumbufu. Before I check, naomba jina lako kamili na tarehe ya kuzaliwa.",
  },
  {
    who: "caller",
    t: 23,
    lang: "sw",
    text: "Ni Juma Mwakyusa, tarehe kumi na mbili, mwezi wa tatu, mwaka themanini na nane.",
  },
  {
    who: "agent",
    t: 34,
    lang: "en",
    text: "Thank you, Juma. I can see the transfer. It is pending and will reflect within 24 hours, with no extra charge.",
  },
  { who: "caller", t: 45, lang: "sw", text: "Sawa, nimeelewa. Asante sana." },
  {
    who: "agent",
    t: 49,
    lang: "mix",
    text: "Karibu. Your reference number ni TZ-4471. Siku njema!",
  },
];
const LENGTH = 56;

/** One row per scorecard check: the line that decided it, whether it was met, and its weight. */
const CHECKS: {
  line: number;
  met: boolean;
  weight: number;
  critical?: boolean;
}[] = [
  { line: 0, met: true, weight: 10 },
  { line: 2, met: true, weight: 25, critical: true },
  { line: 2, met: true, weight: 10 },
  { line: 4, met: true, weight: 20 },
  { line: 6, met: true, weight: 20 },
  { line: 6, met: false, weight: 15 },
];
const SCORE = CHECKS.reduce((a, c) => a + (c.met ? c.weight : 0), 0);
const SWITCHES = LINES.reduce(
  (a, l, i) => a + (i > 0 && l.lang !== LINES[i - 1]!.lang ? 1 : 0),
  0,
);

const TABS = ["transcribe", "score", "coach"] as const;
type Tab = (typeof TABS)[number];

const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function CallDemo({ dict }: { dict: MarketingDict["demo"] }) {
  const uid = useId();
  const [tab, setTab] = useState<Tab>("score");
  const [check, setCheck] = useState(1);
  const [coach, setCoach] = useState<"keep" | "work">("work");
  const listRef = useRef<HTMLOListElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const active =
    tab === "score"
      ? CHECKS[check]!.line
      : tab === "coach"
        ? coach === "keep"
          ? 2
          : 6
        : null;

  // Bring the deciding line into view inside the transcript, without scrolling the page.
  // Not on first render: the transcript opens at its first line.
  const moved = useRef(false);
  useEffect(() => {
    const list = listRef.current;
    if (!moved.current) {
      moved.current = true;
      return;
    }
    if (active == null || !list) return;
    const el = list.querySelector<HTMLElement>(`[data-line="${active}"]`);
    if (!el) return;
    const top = el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2;
    list.scrollTo({ top, behavior: "smooth" });
  }, [active]);

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + TABS.length) % TABS.length;
    setTab(TABS[next]!);
    tabRefs.current[next]?.focus();
  };

  const counts = { sw: 0, en: 0, mix: 0 } as Record<Lang, number>;
  for (const l of LINES) counts[l.lang]++;
  const langColor: Record<Lang, string> = {
    sw: "bg-brand",
    mix: "bg-chart-4",
    en: "bg-foreground/70",
  };

  return (
    <figure aria-label={dict.label} className="w-full">
      <div className="bg-card overflow-hidden rounded-2xl border text-left shadow-[0_1px_0_rgba(29,27,22,0.04),0_32px_64px_-32px_rgba(29,27,22,0.22)]">
        {/* Bar: the three things Coops does to a call, and which call this is */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-3 py-2.5 sm:px-4">
          <div
            role="tablist"
            aria-label={dict.label}
            className="bg-muted flex gap-0.5 rounded-lg p-0.5"
          >
            {TABS.map((t, i) => (
              <button
                key={t}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                role="tab"
                type="button"
                id={`${uid}-tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`${uid}-panel`}
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={cn(
                  "focus-visible:ring-ring/50 rounded-md px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-2",
                  tab === t
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgba(29,27,22,0.12)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {dict.tabs[t]}
              </button>
            ))}
          </div>
          <p className="text-muted-foreground flex items-center gap-3 text-sm">
            <span className="flex items-center gap-2">
              <span
                className="bg-pass size-1.5 rounded-full"
                aria-hidden="true"
              />
              {dict.sample}
            </span>
            <span className="font-mono text-xs tabular-nums">
              {clock(LENGTH)}
            </span>
          </p>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          {/* Transcript */}
          <ol
            ref={listRef}
            className="relative max-h-[340px] overflow-y-auto overscroll-contain p-3 sm:p-4 lg:max-h-[468px]"
          >
            {LINES.map((l, i) => (
              <li
                key={i}
                data-line={i}
                style={{
                  animationDelay: `${150 + i * 110}ms`,
                  animationFillMode: "both",
                }}
                className={cn(
                  "animate-in fade-in slide-in-from-bottom-1 grid grid-cols-[2.75rem_minmax(0,1fr)] gap-3 rounded-xl px-3 py-3 duration-500 transition-colors",
                  active === i && "bg-brand-soft",
                  active != null && active !== i && "opacity-60",
                )}
              >
                <span className="text-muted-foreground pt-0.5 font-mono text-xs tabular-nums">
                  {clock(l.t)}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs">
                    <span
                      className={cn(
                        "font-medium",
                        l.who === "agent"
                          ? "text-brand-ink"
                          : "text-foreground",
                      )}
                    >
                      {l.who === "agent" ? `${dict.agent}, Neema` : dict.caller}
                    </span>
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          langColor[l.lang],
                        )}
                        aria-hidden="true"
                      />
                      {dict.langs[l.lang]}
                    </span>
                  </p>
                  <p
                    lang={l.lang === "en" ? "en" : "sw"}
                    className="mt-1 text-[0.9375rem] leading-relaxed text-pretty"
                  >
                    {l.text}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {/* What Coops made of it */}
          <div
            id={`${uid}-panel`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${tab}`}
            className="bg-surface/60 border-t p-5 sm:p-6 lg:border-t-0 lg:border-l"
          >
            {tab === "transcribe" && (
              <div className="grid gap-6">
                <div>
                  <h3 className="font-serif text-2xl leading-tight tracking-[-0.02em]">
                    {dict.transcribeTitle}
                  </h3>
                  <p className="text-muted-foreground mt-2 text-sm text-pretty">
                    {dict.transcribeBody}
                  </p>
                </div>
                <dl className="grid grid-cols-3 divide-x border-y">
                  {[
                    [dict.lines, LINES.length],
                    [dict.switches, SWITCHES],
                    [dict.length, clock(LENGTH)],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="px-3 py-3 first:pl-0">
                      <dt className="text-muted-foreground text-xs">{k}</dt>
                      <dd className="mt-1 font-serif text-3xl tracking-[-0.03em] tabular-nums">
                        {v}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <p className="text-muted-foreground text-xs">{dict.share}</p>
                  <div
                    className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full"
                    aria-hidden="true"
                  >
                    {(["sw", "mix", "en"] as const).map((k) => (
                      <span
                        key={k}
                        className={langColor[k]}
                        style={{
                          width: `${(counts[k] / LINES.length) * 100}%`,
                        }}
                      />
                    ))}
                  </div>
                  <ul className="mt-3 grid gap-1.5 text-sm">
                    {(["sw", "mix", "en"] as const).map((k) => (
                      <li
                        key={k}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={cn("size-2 rounded-full", langColor[k])}
                            aria-hidden="true"
                          />
                          {dict.langs[k]}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {counts[k]} / {LINES.length}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {tab === "score" && (
              <div className="grid gap-5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h3 className="text-muted-foreground text-sm">
                      {dict.scoreTitle}
                    </h3>
                    <p className="mt-1 font-serif text-6xl leading-none tracking-[-0.04em] tabular-nums">
                      {SCORE}
                      <span className="text-muted-foreground text-3xl">%</span>
                    </p>
                  </div>
                  <div className="grid justify-items-end gap-1 pb-1 text-sm">
                    <span className="bg-pass-soft text-pass rounded-full px-2.5 py-0.5 font-medium">
                      {dict.passed}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {dict.passMark}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-muted-foreground mb-2 text-xs">
                    {dict.evidenceHint}
                  </p>
                  <ul className="grid gap-0.5">
                    {CHECKS.map((c, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          aria-pressed={check === i}
                          onClick={() => setCheck(i)}
                          className={cn(
                            "focus-visible:ring-ring/50 grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2",
                            check === i
                              ? "bg-card shadow-[0_0_0_1px_var(--border)]"
                              : "hover:bg-card/70",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid size-4 place-items-center rounded-full",
                              c.met
                                ? "bg-pass-soft text-pass"
                                : "bg-alert-soft text-alert",
                            )}
                          >
                            {c.met ? (
                              <Check className="size-3" strokeWidth={3} />
                            ) : (
                              <X className="size-3" strokeWidth={3} />
                            )}
                            <span className="sr-only">
                              {c.met ? dict.met : dict.missed}
                            </span>
                          </span>
                          <span className="min-w-0 text-pretty">
                            {dict.criteria[i]}
                            {c.critical && (
                              <span className="text-review ml-1.5 text-xs font-medium">
                                {dict.critical}
                              </span>
                            )}
                          </span>
                          <span className="text-muted-foreground pt-0.5 font-mono text-xs tabular-nums">
                            {clock(LINES[c.line]!.t)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {!CHECKS[check]!.met && (
                    <p className="bg-alert-soft text-alert mt-3 rounded-lg px-3 py-2 text-sm">
                      {dict.missedNote}
                    </p>
                  )}
                </div>
              </div>
            )}

            {tab === "coach" && (
              <div className="grid gap-4">
                <h3 className="font-serif text-2xl leading-tight tracking-[-0.02em]">
                  {dict.coachTitle}
                </h3>
                {(
                  [
                    [
                      "keep",
                      dict.keep,
                      dict.keepBody,
                      ThumbsUp,
                      "text-pass bg-pass-soft",
                      2,
                    ],
                    [
                      "work",
                      dict.work,
                      dict.workBody,
                      Target,
                      "text-review bg-review-soft",
                      6,
                    ],
                  ] as const
                ).map(([key, title, body, Icon, tone, line]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={coach === key}
                    onClick={() => setCoach(key)}
                    className={cn(
                      "focus-visible:ring-ring/50 grid grid-cols-[2rem_minmax(0,1fr)] gap-3 rounded-xl p-3 text-left transition-colors outline-none focus-visible:ring-2",
                      coach === key
                        ? "bg-card shadow-[0_0_0_1px_var(--border)]"
                        : "hover:bg-card/70",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-lg",
                        tone,
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="grid gap-1">
                      <span className="text-sm font-medium">{title}</span>
                      <span className="text-muted-foreground text-sm text-pretty">
                        {body}
                      </span>
                      <span className="text-brand-ink font-mono text-xs tabular-nums">
                        {dict.jump} {clock(LINES[line]!.t)}
                      </span>
                    </span>
                  </button>
                ))}
                <blockquote className="border-brand mt-1 border-l-2 pl-4">
                  <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <Quote className="size-3" aria-hidden="true" />
                    {dict.tryLine}
                  </p>
                  <p
                    lang="sw"
                    className="mt-1.5 font-serif text-xl leading-snug tracking-[-0.01em]"
                  >
                    Kabla hatujamaliza, kuna jambo lingine nikusaidie?
                  </p>
                </blockquote>
              </div>
            )}
          </div>
        </div>
      </div>
      <figcaption className="text-muted-foreground mt-3 text-center text-xs">
        {dict.note}
      </figcaption>
    </figure>
  );
}
