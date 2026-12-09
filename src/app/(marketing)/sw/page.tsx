import { Landing, landingMetadata } from "@/components/marketing/landing";

export const revalidate = 300;
export const metadata = landingMetadata("sw");

export default function SwahiliHomePage() {
  return <Landing locale="sw" />;
}
