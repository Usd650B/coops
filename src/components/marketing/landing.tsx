import type { Metadata } from "next";
import { marketingDict } from "@/i18n/marketing";
import { getPricing, getTestimonials, getUgc, type Locale } from "@/lib/marketing/data";
import { publicEnv } from "@/lib/env";
import { WorkspaceShell } from "./workspace-shell";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { FeatureBento } from "./feature-bento";
import { Pricing } from "./pricing";
import { ReelSection, StillsSection } from "./product-sections";
import {
  EastAfricaSection,
  FaqSection,
  FinalCta,
  IndustriesSection,
  PhotoSection,
  ProblemSection,
  SecuritySection,
  SiteFooter,
  TestimonialsSection,
  UgcSection,
} from "./sections";

export function landingMetadata(locale: Locale): Metadata {
  const d = marketingDict[locale];
  return {
    title: { absolute: d.meta.title },
    description: d.meta.description,
    alternates: { canonical: locale === "sw" ? "/sw" : "/", languages: { en: "/", sw: "/sw", "x-default": "/" } },
    openGraph: {
      type: "website",
      siteName: "Coops",
      title: d.meta.title,
      description: d.meta.description,
      url: locale === "sw" ? "/sw" : "/",
      locale: locale === "sw" ? "sw_TZ" : "en_US",
    },
    twitter: { card: "summary_large_image", title: d.meta.title, description: d.meta.description },
  };
}

export async function Landing({ locale }: { locale: Locale }) {
  const dict = marketingDict[locale];
  const [ugc, testimonials, pricing] = await Promise.all([getUgc(), getTestimonials(locale), getPricing()]);
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;

  // Structured data: organization + software. No ratings or reviews (we don't fabricate any).
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${site}/#org`, name: "Coops", url: site, logo: `${site}/icon.svg` },
      {
        "@type": "SoftwareApplication",
        name: "Coops",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: dict.meta.description,
        inLanguage: ["en", "sw"],
        publisher: { "@id": `${site}/#org` },
        ...(pricing
          ? {
              offers: {
                "@type": "Offer",
                price: "0",
                priceCurrency: "USD",
                description: `First ${pricing.settings.freePilotCalls} scored calls free`,
              },
            }
          : {}),
      },
    ],
  };

  return (
    <div lang={locale}>
      <a href="#main" className="bg-foreground text-background sr-only z-[60] rounded px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        {dict.common.skip}
      </a>
      <WorkspaceShell dict={dict} locale={locale}>
      <main id="main">
        <Hero dict={dict} />
        <ReelSection dict={dict.reel} />
        <UgcSection videos={ugc.videos} dict={dict.ugc} />
        <ProblemSection dict={dict.problem} />
        <HowItWorks dict={dict.how} />
        <FeatureBento dict={dict.features} />
        <EastAfricaSection dict={dict.eastAfrica} />
        <StillsSection dict={dict.stills} />
        <PhotoSection photos={ugc.photos} dict={dict.photos} />
        <TestimonialsSection items={testimonials} dict={dict.testimonials} />
        <IndustriesSection dict={dict.industries} />
        <SecuritySection dict={dict.security} locale={locale} />
        <Pricing pricing={pricing} dict={dict.pricing} locale={locale} />
        <FaqSection dict={dict.faq} />
        <FinalCta dict={dict.finalCta} />
      </main>
      <SiteFooter dict={dict.footer} locale={locale} alternatePath={{ en: "/", sw: "/sw" }} />
      </WorkspaceShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </div>
  );
}
