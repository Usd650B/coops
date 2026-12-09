import { Landing, landingMetadata } from "@/components/marketing/landing";

export const revalidate = 300; // CMS + pricing changes show up within 5 minutes
export const metadata = landingMetadata("en");

export default function HomePage() {
  return <Landing locale="en" />;
}
