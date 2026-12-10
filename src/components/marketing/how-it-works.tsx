import type { MarketingDict } from "@/i18n/marketing";
import { Eyebrow, Section, SectionTitle } from "./primitives";
import { ScoreSnippet, TranscriptSnippet, UploadSnippet } from "./ui-snippets";

const SCREENS = [UploadSnippet, TranscriptSnippet, ScoreSnippet];

/** The three steps as a plain section: three cards side by side, stacked on phones. */
export function HowItWorks({ dict }: { dict: MarketingDict["how"] }) {
  const total = String(dict.steps.length).padStart(2, "0");
  return (
    <Section id="how" labelledBy="how-title">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="how-title">{dict.title}</SectionTitle>
      <ol className="mt-12 grid gap-6 lg:grid-cols-3">
        {dict.steps.map((step, i) => {
          const Screen = SCREENS[i]!;
          return (
            <li
              key={step.title}
              className="bg-card flex min-w-0 flex-col gap-6 rounded-3xl border p-6 sm:p-7"
            >
              <div>
                <span className="text-brand-ink font-mono text-sm">
                  {String(i + 1).padStart(2, "0")} / {total}
                </span>
                <h3 className="mt-3 font-serif text-2xl leading-tight sm:text-3xl">
                  {step.title}
                </h3>
                <p className="text-muted-foreground mt-3 text-sm leading-relaxed text-pretty">
                  {step.body}
                </p>
              </div>
              <div
                className="bg-muted/40 mt-auto min-w-0 rounded-2xl border p-4"
                aria-hidden="true"
              >
                <Screen />
              </div>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
