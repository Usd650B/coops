"use client";

import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";
import { Eyebrow, SectionTitle, WRAP } from "./primitives";
import { SpiralGallery } from "./spiral-gallery";
import { ScoreSnippet, TranscriptSnippet, UploadSnippet } from "./ui-snippets";

const SCREENS = [UploadSnippet, TranscriptSnippet, ScoreSnippet];

/**
 * The three steps as a spiral gallery on wide screens (each step swings round to the front as
 * you scroll), and a plain vertical list on phones, short screens and with reduced motion.
 */
export function HowItWorks({ dict }: { dict: MarketingDict["how"] }) {
  const total = String(dict.steps.length).padStart(2, "0");

  const card = (i: number, inSpiral: boolean) => {
    const step = dict.steps[i]!;
    const Screen = SCREENS[i]!;
    return (
      <article
        className={cn(
          "bg-card rounded-3xl border",
          inSpiral
            ? "grid gap-6 p-7"
            : "grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:items-center",
        )}
      >
        <div className="min-w-0">
          <span className="text-brand-ink font-mono text-sm">
            {String(i + 1).padStart(2, "0")} / {total}
          </span>
          <h3
            className={cn(
              "mt-3 font-serif leading-tight",
              inSpiral
                ? "text-3xl"
                : "text-[length:var(--text-h3)] sm:text-4xl",
            )}
          >
            {step.title}
          </h3>
          <p
            className={cn(
              "text-muted-foreground mt-3 text-pretty",
              inSpiral ? "text-sm leading-relaxed" : "prose-measure mt-4",
            )}
          >
            {step.body}
          </p>
        </div>
        <div
          className={cn(
            "bg-muted/40 min-w-0 rounded-2xl border",
            inSpiral ? "p-4" : "p-4 sm:p-6",
          )}
          aria-hidden="true"
        >
          <Screen />
        </div>
      </article>
    );
  };

  return (
    <SpiralGallery
      id="how"
      titleId="how-title"
      eyebrow={dict.eyebrow}
      title={dict.title}
      count={dict.steps.length}
      itemKey={(i) => dict.steps[i]!.title}
      renderCard={(i) => card(i, true)}
      cardWidth={460}
      ordered
      fallback={
        <div className="py-20 sm:py-28">
          <div className={WRAP}>
            <Eyebrow>{dict.eyebrow}</Eyebrow>
            <SectionTitle id="how-title">{dict.title}</SectionTitle>
          </div>
          <ol className={cn(WRAP, "mt-12 grid gap-6")}>
            {dict.steps.map((s, i) => (
              <li key={s.title} className="min-w-0">
                {card(i, false)}
              </li>
            ))}
          </ol>
        </div>
      }
    />
  );
}
