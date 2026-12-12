import type { MarketingDict } from "@/i18n/marketing";
import { Section, SectionTitle } from "./primitives";

/** The three steps, in order: numbered because they are a sequence. */
export function HowItWorks({ dict }: { dict: MarketingDict["how"] }) {
  return (
    <Section id="how" labelledBy="how-title">
      <SectionTitle id="how-title">{dict.title}</SectionTitle>
      <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-0 md:divide-x">
        {dict.steps.map((step, i) => (
          <li
            key={step.title}
            className="grid content-start gap-4 md:px-8 md:first:pl-0 md:last:pr-0"
          >
            <span
              className="text-brand-ink font-serif text-6xl leading-none tracking-[-0.04em] tabular-nums"
              aria-hidden="true"
            >
              {i + 1}
            </span>
            <h3 className="mt-4 text-lg font-medium">{step.title}</h3>
            <p className="text-muted-foreground max-w-[42ch] text-pretty">
              {step.body}
            </p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
