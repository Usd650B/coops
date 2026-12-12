import Image from "next/image";
import Link from "next/link";
import { Banknote, Globe2, Languages, MapPin, Plus, ShieldCheck, Smartphone, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { localePath, type MarketingDict } from "@/i18n/marketing";
import type { Locale, Testimonial, UgcPhoto, UgcVideo } from "@/lib/marketing/data";
import { cn } from "@/lib/utils";
import { DevPlaceholder, Lead, Section, SectionTitle, WRAP } from "./primitives";
import { ProblemDots } from "./problem-dots";
import { UgcVideoWall } from "./ugc-video-wall";
import { PhotoStrip } from "./photo-strip";

export function UgcSection({ videos, dict }: { videos: UgcVideo[]; dict: MarketingDict["ugc"] }) {
  if (videos.length === 0) {
    if (process.env.NODE_ENV !== "development") return null;
    return (
      <Section labelledBy="ugc-title">
        <SectionTitle id="ugc-title">{dict.title}</SectionTitle>
        <div className="mt-8">
          <DevPlaceholder label="Dev only">{dict.devPlaceholder}</DevPlaceholder>
        </div>
      </Section>
    );
  }
  return (
    <Section labelledBy="ugc-title">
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
      <div className="grid items-center gap-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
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
      <SectionTitle id="ea-title">{dict.title}</SectionTitle>
      <ul className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-0 lg:divide-x">
        {dict.items.map((item, i) => {
          const Icon = EA_ICONS[i] ?? Zap;
          return (
            <li key={item.title} className="lg:px-6 lg:first:pl-0 lg:last:pr-0">
              <Icon className="text-brand-ink size-5" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="mt-5 font-medium">{item.title}</h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">{item.body}</p>
            </li>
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
        <SectionTitle id="photos-title">{dict.title}</SectionTitle>
        <div className="mt-8">
          <DevPlaceholder label="Dev only">{dict.devPlaceholder}</DevPlaceholder>
        </div>
      </Section>
    );
  }
  return (
    <Section labelledBy="photos-title">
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
      <SectionTitle id="testimonials-title">{dict.title}</SectionTitle>
      <ul className="mt-12 grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
        {items.map((q) => (
          <li key={q.id}>
            <figure className="flex h-full flex-col border-t pt-6">
              <blockquote className="flex-1 font-serif text-xl leading-snug tracking-[-0.01em] text-pretty">“{q.quote}”</blockquote>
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

export function SecuritySection({ dict, locale }: { dict: MarketingDict["security"]; locale: Locale }) {
  return (
    <Section id="security" tone="paper" labelledBy="security-title">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SectionTitle id="security-title">{dict.title}</SectionTitle>
          <Button asChild variant="outline" className="mt-8">
            <Link href={localePath(locale, "/security")}>{dict.cta}</Link>
          </Button>
        </div>
        <ul className="divide-y border-y lg:col-span-6 lg:col-start-7">
          {dict.points.map((p) => (
            <li key={p} className="flex items-start gap-4 py-4">
              <ShieldCheck className="text-pass mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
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
          <SectionTitle id="faq-title">{dict.title}</SectionTitle>
        </div>
        {/* Native <details>: keyboard accessible and works without JavaScript. */}
        <div className="divide-y border-y lg:col-span-8">
          {dict.items.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-md py-5 text-left text-[1.0625rem] font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <Plus className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open:rotate-45" aria-hidden="true" />
              </summary>
              <p className="text-muted-foreground max-w-[65ch] pb-6 text-pretty">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function FinalCta({ dict }: { dict: MarketingDict["finalCta"] }) {
  return (
    <Section id="get-started" tone="dark" labelledBy="final-title">
      <div className="mx-auto max-w-3xl text-center">
        <h2
          id="final-title"
          className="font-serif text-[clamp(2.5rem,1.6rem+4vw,4.5rem)] leading-[1.02] font-normal tracking-[-0.04em] text-balance"
        >
          {dict.title}
        </h2>
        <p className="text-muted-foreground mx-auto mt-5 max-w-[50ch] text-[length:var(--text-lead)]">{dict.sub}</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-11 px-5 text-[0.9375rem]">
            <Link href="/signup">{dict.primary}</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-11 px-5 text-[0.9375rem]">
            <Link href="/contact-sales">{dict.secondary}</Link>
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
        { href: localePath(locale, "/security"), label: dict.links.security },
        { href: "/login", label: dict.links.login },
      ],
    },
    { title: dict.company, links: [{ href: "/contact-sales", label: dict.links.demo }] },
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
    <footer className="border-t">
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
              className="aria-[current]:bg-muted rounded-md px-2 py-1"
            >
              English
            </Link>
            <Link
              href={alternatePath.sw}
              hrefLang="sw"
              lang="sw"
              aria-current={locale === "sw" ? "true" : undefined}
              className="aria-[current]:bg-muted rounded-md px-2 py-1"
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
