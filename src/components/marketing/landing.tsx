import type { Metadata } from "next";
import { marketingDict } from "@/i18n/marketing";
import { getTestimonials, type Locale } from "@/lib/marketing/data";
import { publicEnv } from "@/lib/env";
import { SiteHeader } from "./site-header";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { FeatureList } from "./feature-list";
import { IndustriesSection } from "./industries";
import {
  EastAfricaSection,
  FaqSection,
  FinalCta,
  OrbitSection,
  ProblemSection,
  RadarSection,
  SecuritySection,
  SiteFooter,
  TestimonialsSection,
} from "./sections";

export function landingMetadata(locale: Locale): Metadata {
  const d = marketingDict[locale];
  return {
    title: { absolute: d.meta.title },
    description: d.meta.description,
    alternates: {
      canonical: locale === "sw" ? "/sw" : "/",
      languages: { en: "/", sw: "/sw", "x-default": "/" },
    },
    openGraph: {
      type: "website",
      siteName: "Coops",
      title: d.meta.title,
      description: d.meta.description,
      url: locale === "sw" ? "/sw" : "/",
      locale: locale === "sw" ? "sw_TZ" : "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: d.meta.title,
      description: d.meta.description,
    },
  };
}

export async function Landing({ locale }: { locale: Locale }) {
  const dict = marketingDict[locale];
  const testimonials = await getTestimonials(locale);
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;

  // Structured data: organization + software. No ratings or reviews (we don't fabricate any).
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${site}/#org`,
        name: "Coops",
        url: site,
        logo: `${site}/icon.svg`,
      },
      {
        "@type": "SoftwareApplication",
        name: "Coops",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: dict.meta.description,
        inLanguage: ["en", "sw"],
        publisher: { "@id": `${site}/#org` },
      },
    ],
  };

  return (
    <div lang={locale}>
      <a
        href="#main"
        className="bg-foreground text-background sr-only z-[60] rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {dict.common.skip}
      </a>
      <SiteHeader dict={dict.nav} locale={locale} />
      <main id="main">
        <Hero dict={dict} />
        <ProblemSection dict={dict.problem} />
        <HowItWorks dict={dict.how} />
        <OrbitSection dict={dict.orbit} />
        <FeatureList dict={dict.features} />
        <EastAfricaSection dict={dict.eastAfrica} />
        <IndustriesSection dict={dict.industries} />
        <RadarSection dict={dict.radar} />
        <TestimonialsSection items={testimonials} dict={dict.testimonials} />
        <SecuritySection dict={dict.security} locale={locale} />
        <FaqSection dict={dict.faq} />
        <FinalCta dict={dict.finalCta} />
      </main>
      <SiteFooter
        dict={dict.footer}
        locale={locale}
        alternatePath={{ en: "/", sw: "/sw" }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
    </div>
  );
}
