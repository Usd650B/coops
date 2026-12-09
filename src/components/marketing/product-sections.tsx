import Image from "next/image";
import type { MarketingDict } from "@/i18n/marketing";
import { shotBlurDataUrl, SHOT_SIZE } from "./product-shots";
import { Eyebrow, Lead, Section, SectionTitle } from "./primitives";
import { ProductReel } from "./product-reel";

export function ReelSection({ dict }: { dict: MarketingDict["reel"] }) {
  return (
    <Section id="see-it-work" labelledBy="reel-title" tone="paper">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="reel-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
      <div className="mt-12">
        <ProductReel dict={dict} />
      </div>
    </Section>
  );
}

export function StillsSection({ dict }: { dict: MarketingDict["stills"] }) {
  const blur = shotBlurDataUrl();
  return (
    <Section id="screens" labelledBy="stills-title" tone="paper">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="stills-title">{dict.title}</SectionTitle>
      <ul className="mt-12 grid gap-6 md:grid-cols-2">
        {dict.items.map((s) => (
          <li key={s.key}>
            <figure>
              <div className="bg-card overflow-hidden rounded-2xl border shadow-[0_20px_50px_-30px_rgba(11,15,26,.35)]">
                <Image
                  src={`/product-shots/${s.key}.png`}
                  alt={s.alt}
                  width={SHOT_SIZE.width}
                  height={SHOT_SIZE.height}
                  sizes="(min-width: 768px) 50vw, 100vw"
                  placeholder="blur"
                  blurDataURL={blur}
                  className="h-auto w-full"
                />
              </div>
              <figcaption className="text-muted-foreground mt-3 text-sm">{s.caption}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground mt-6 text-xs">{dict.note}</p>
    </Section>
  );
}
