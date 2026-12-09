import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Banknote, Building2, Globe2, HeartPulse, Landmark, Languages, Lock, MapPin, Plus, Radio, Shield, Smartphone, Users, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { localePath, type MarketingDict } from "@/i18n/marketing";
import type { Locale, Testimonial, UgcPhoto, UgcVideo } from "@/lib/marketing/data";
import { DevPlaceholder, Eyebrow, Lead, Section, SectionTitle, WRAP } from "./primitives";
import { Reveal } from "./reveal";
import { ProblemDots } from "./problem-dots";
import { UgcVideoWall } from "./ugc-video-wall";
import { PhotoStrip } from "./photo-strip";

export function UgcSection({ videos, dict }: { videos: UgcVideo[]; dict: MarketingDict["ugc"] }) {
  if (videos.length === 0) {
    if (process.env.NODE_ENV !== "development") return null;
    return (
      <Section labelledBy="ugc-title">
        <Eyebrow>{dict.eyebrow}</Eyebrow>
        <SectionTitle id="ugc-title">{dict.title}</SectionTitle>
        <div className="mt-8">
          <DevPlaceholder label="Dev only">{dict.devPlaceholder}</DevPlaceholder>
        </div>
      </Section>
    );
  }
  return (
    <Section labelledBy="ugc-title">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="ugc-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
      <div className="mt-12">
        <UgcVideoWall videos={videos} dict={dict} />
      </div>
    </Section>
  );
}

export function ProblemSection({ dict }: { dict: MarketingDict["problem"] }) {
  return (
    <Section id="problem" tone="dark" labelledBy="problem-title">
      <div className="grid items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Eyebrow>{dict.eyebrow}</Eyebrow>
          <SectionTitle id="problem-title">{dict.title}</SectionTitle>
          <Lead>{dict.body}</Lead>
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <ProblemDots dict={dict} />
        </div>
      </div>
    </Section>
  );
}

const EA_ICONS = [Languages, MapPin, Globe2, Smartphone, Banknote];

export function EastAfricaSection({ dict }: { dict: MarketingDict["eastAfrica"] }) {
  return (
    <Section id="east-africa" tone="dark" labelledBy="ea-title">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="ea-title">{dict.title}</SectionTitle>
      <ul className="mt-12 grid gap-px overflow-hidden rounded-2xl border bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-5">
        {dict.items.map((item, i) => {
          const Icon = EA_ICONS[i] ?? Zap;
          return (
            <Reveal as="li" key={item.title} delay={i * 70} className="bg-background p-6">
              <Icon className="text-brand-ink size-5" aria-hidden="true" />
              <h3 className="mt-4 font-medium">{item.title}</h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">{item.body}</p>
            </Reveal>
          );
        })}
      </ul>
    </Section>
  );
}

export function PhotoSection({ photos, dict }: { photos: UgcPhoto[]; dict: MarketingDict["photos"] }) {
  if (photos.length === 0) {
    if (process.env.NODE_ENV !== "development") return null;
    return (
      <Section labelledBy="photos-title">
        <Eyebrow>{dict.eyebrow}</Eyebrow>
        <SectionTitle id="photos-title">{dict.title}</SectionTitle>
        <div className="mt-8">
          <DevPlaceholder label="Dev only">{dict.devPlaceholder}</DevPlaceholder>
        </div>
      </Section>
    );
  }
  return (
    <Section labelledBy="photos-title">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="photos-title">{dict.title}</SectionTitle>
      <div className="mt-10">
        <PhotoStrip photos={photos} />
      </div>
    </Section>
  );
}

export function TestimonialsSection({ items, dict }: { items: Testimonial[]; dict: MarketingDict["testimonials"] }) {
  if (items.length === 0) return null; // never show invented quotes
  return (
    <Section labelledBy="testimonials-title" tone="paper">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="testimonials-title">{dict.title}</SectionTitle>
      <ul className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((q) => (
          <li key={q.id}>
            <figure className="bg-background flex h-full flex-col rounded-2xl border p-6">
              <blockquote className="flex-1 font-serif text-xl leading-snug text-pretty">“{q.quote}”</blockquote>
              <figcaption className="mt-6 flex items-center gap-3 text-sm">
                {q.photo && <Image src={q.photo} alt="" width={40} height={40} className="size-10 rounded-full object-cover" />}
                <span>
                  <span className="block font-medium">{q.personName}</span>
                  <span className="text-muted-foreground">{[q.personRole, q.company].filter(Boolean).join(", ")}</span>
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const INDUSTRY_ICONS = [Landmark, Radio, Shield, Zap, HeartPulse, Users, Building2];

export function IndustriesSection({ dict }: { dict: MarketingDict["industries"] }) {
  return (
    <Section id="industries" labelledBy="industries-title">
      <Eyebrow>{dict.eyebrow}</Eyebrow>
      <SectionTitle id="industries-title">{dict.title}</SectionTitle>
      <Lead>{dict.sub}</Lead>
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {dict.items.map((ind, i) => {
          const Icon = INDUSTRY_ICONS[i] ?? Building2;
          return (
            <Reveal as="li" key={ind.name} delay={(i % 4) * 70} className="bg-card rounded-2xl border p-6">
              <div className="flex items-center gap-2.5">
                <Icon className="text-brand-ink size-5" aria-hidden="true" />
                <h3 className="font-medium">{ind.name}</h3>
              </div>
              <ul className="mt-4 grid gap-2 text-sm">
                {ind.checks.map((c) => (
                  <li key={c} className="text-muted-foreground flex gap-2">
                    <span className="bg-pass mt-2 size-1.5 shrink-0 rounded-full" aria-hidden="true" />
                    {c}
                  </li>
                ))}
              </ul>
            </Reveal>
          );
        })}
      </ul>
    </Section>
  );
}

export function SecuritySection({ dict, locale }: { dict: MarketingDict["security"]; locale: Locale }) {
  return (
    <Section id="security" tone="dark" labelledBy="security-title">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-5">
          <Eyebrow>{dict.eyebrow}</Eyebrow>
          <SectionTitle id="security-title">{dict.title}</SectionTitle>
          <Button asChild variant="outline" className="mt-8">
            <Link href={localePath(locale, "/security")}>
              {dict.cta} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <ul className="grid gap-3 lg:col-span-6 lg:col-start-7">
          {dict.points.map((p) => (
            <li key={p} className="bg-card flex items-start gap-3 rounded-xl border p-4">
              <Lock className="text-pass mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function FaqSection({ dict }: { dict: MarketingDict["faq"] }) {
  return (
    <Section id="faq" labelledBy="faq-title">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Eyebrow>{dict.eyebrow}</Eyebrow>
          <SectionTitle id="faq-title">{dict.title}</SectionTitle>
        </div>
        {/* Native <details>: keyboard accessible and works without JavaScript. */}
        <div className="divide-y border-y lg:col-span-8">
          {dict.items.map((item) => (
            <details key={item.q} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-md py-4 text-left text-base font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open:rotate-45" aria-hidden="true" />
              </summary>
              <p className="text-muted-foreground prose-measure pb-5 text-pretty">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function FinalCta({ dict }: { dict: MarketingDict["finalCta"] }) {
  return (
    <Section id="get-started" tone="dark" labelledBy="final-title" className="overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-50"
        style={{ background: "radial-gradient(40% 60% at 50% 100%, color-mix(in oklab, var(--accent-brand) 22%, transparent), transparent 70%)" }}
      />
      <div className="relative mx-auto max-w-3xl text-center">
        <h2 id="final-title" className="font-serif text-[length:var(--text-h1)] leading-[1.05] text-balance">
          {dict.title}
        </h2>
        <p className="text-muted-foreground mx-auto mt-5 max-w-[50ch] text-[length:var(--text-lead)]">{dict.sub}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-12 px-6 text-base">
            <Link href="/signup">{dict.primary}</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
            <Link href="/demo">{dict.secondary}</Link>
          </Button>
        </div>
      </div>
    </Section>
  );
}

export function SiteFooter({ dict, locale, alternatePath }: { dict: MarketingDict["footer"]; locale: Locale; alternatePath: { en: string; sw: string } }) {
  const cols = [
    {
      title: dict.product,
      links: [
        { href: `${localePath(locale)}#product`, label: dict.links.features },
        { href: `${localePath(locale)}#pricing`, label: dict.links.pricing },
        { href: localePath(locale, "/security"), label: dict.links.security },
        { href: "/login", label: dict.links.login },
      ],
    },
    { title: dict.company, links: [{ href: "/demo", label: dict.links.demo }] },
    {
      title: dict.legal,
      links: [
        { href: "/legal/terms", label: dict.links.terms },
        { href: "/legal/privacy", label: dict.links.privacy },
        { href: "/legal/dpa", label: dict.links.dpa },
      ],
    },
  ];
  return (
    <footer className="dark bg-background text-foreground border-t">
      <div className={cn(WRAP, "grid gap-10 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]")}>
        <div>
          <Logo />
          <p className="text-muted-foreground mt-4 max-w-[34ch] text-sm">{dict.tagline}</p>
          <nav aria-label={dict.language} className="mt-6 flex items-center gap-1 text-sm">
            <Globe2 className="text-muted-foreground mr-1 size-4" aria-hidden="true" />
            <Link
              href={alternatePath.en}
              hrefLang="en"
              lang="en"
              aria-current={locale === "en" ? "true" : undefined}
              className="aria-[current]:bg-muted rounded px-2 py-1"
            >
              English
            </Link>
            <Link
              href={alternatePath.sw}
              hrefLang="sw"
              lang="sw"
              aria-current={locale === "sw" ? "true" : undefined}
              className="aria-[current]:bg-muted rounded px-2 py-1"
            >
              Kiswahili
            </Link>
          </nav>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h2 className="text-sm font-medium">{c.title}</h2>
            <ul className="mt-4 grid gap-2.5 text-sm">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-muted-foreground hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className={cn(WRAP, "text-muted-foreground border-t py-6 text-xs")}>
        © {new Date().getFullYear()} Coops. {dict.rights}
      </div>
    </footer>
  );
}
