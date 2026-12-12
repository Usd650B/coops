import {
  ClipboardList,
  FileOutput,
  Languages,
  Lightbulb,
  MessageSquareQuote,
  OctagonX,
  Scale,
  UsersRound,
} from "lucide-react";
import type { MarketingDict } from "@/i18n/marketing";
import { Section, SectionTitle } from "./primitives";

const ICONS = {
  import: ClipboardList,
  autozero: OctagonX,
  evidence: MessageSquareQuote,
  language: Languages,
  calibration: Scale,
  coaching: UsersRound,
  insights: Lightbulb,
  exports: FileOutput,
} as const;

/** What a QA team gets, as a two-column index: title and one plain sentence each. */
export function FeatureList({ dict }: { dict: MarketingDict["features"] }) {
  const items = Object.entries(dict.items) as [
    keyof typeof ICONS,
    { title: string; body: string },
  ][];
  return (
    <Section id="product" labelledBy="features-title" tone="paper">
      <div className="grid gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <SectionTitle
          id="features-title"
          className="lg:sticky lg:top-28 lg:self-start"
        >
          {dict.title}
        </SectionTitle>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {items.map(([key, item]) => {
            const Icon = ICONS[key];
            return (
              <li key={key} className="border-t py-7">
                <Icon
                  className="text-brand-ink size-5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h3 className="mt-4 font-medium">{item.title}</h3>
                <p className="text-muted-foreground mt-2 text-[0.9375rem] text-pretty">
                  {item.body}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </Section>
  );
}
