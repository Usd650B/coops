import type { MarketingDict } from "@/i18n/marketing";
import { cn } from "@/lib/utils";
import { Eyebrow, Section, SectionTitle } from "./primitives";
import { Reveal } from "./reveal";
import {
  CalibrationSnippet,
  CoachingSnippet,
  EvidenceSnippet,
  ExportsSnippet,
  ImportSnippet,
  InsightsSnippet,
  LanguageSnippet,
  ScoreSnippet,
} from "./ui-snippets";

const TILES = [
  { key: "import", Snippet: ImportSnippet, span: "md:col-span-2" },
  { key: "autozero", Snippet: ScoreSnippet, span: "md:row-span-2" },
  { key: "evidence", Snippet: EvidenceSnippet, span: "" },
  { key: "language", Snippet: LanguageSnippet, span: "" },
  { key: "calibration", Snippet: CalibrationSnippet, span: "" },
  { key: "coaching", Snippet: CoachingSnippet, span: "" },
  { key: "insights", Snippet: InsightsSnippet, span: "" },
  { key: "exports", Snippet: ExportsSnippet, span: "md:col-span-2" },
] as const;

export function FeatureBento({ dict }: { dict: MarketingDict["features"] }) {
  return (
    <Section id="product" labelledBy="features-title" tone="paper">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="features-title">{dict.title}</SectionTitle>
      <ul className="mt-12 grid auto-rows-auto gap-4 md:grid-cols-3">
        {TILES.map(({ key, Snippet, span }, i) => {
          const item = dict.items[key];
          return (
            <Reveal as="li" key={key} delay={(i % 3) * 80} className={cn("bg-background flex flex-col rounded-2xl border p-5 sm:p-6", span)}>
              <h3 className="font-medium">{item.title}</h3>
              <p className="text-muted-foreground mt-1.5 text-sm text-pretty">{item.body}</p>
              <div className="bg-card mt-5 flex-1 rounded-xl border p-4" aria-hidden="true">
                <Snippet />
              </div>
            </Reveal>
          );
        })}
      </ul>
    </Section>
  );
}
