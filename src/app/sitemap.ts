import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicEnv.NEXT_PUBLIC_SITE_URL;
  const pair = (en: string, sw: string, priority: number): MetadataRoute.Sitemap => [
    { url: `${site}${en}`, changeFrequency: "weekly", priority, alternates: { languages: { en: `${site}${en}`, sw: `${site}${sw}` } } },
    { url: `${site}${sw}`, changeFrequency: "weekly", priority, alternates: { languages: { en: `${site}${en}`, sw: `${site}${sw}` } } },
  ];
  return [...pair("/", "/sw", 1), ...pair("/pricing", "/sw/pricing", 0.8), ...pair("/security", "/sw/security", 0.6), { url: `${site}/contact-sales`, changeFrequency: "monthly", priority: 0.7 }];
}
