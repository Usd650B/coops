import {
  PricingPage,
  pricingMetadata,
} from "@/components/marketing/pricing-page";

export const metadata = pricingMetadata("sw");

export default function Page() {
  return <PricingPage locale="sw" />;
}
