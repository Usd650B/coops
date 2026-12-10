import type { Metadata } from "next";
import { MarketingPageShell, ProseHeader } from "@/components/marketing/page-shell";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = {
  title: "Talk to sales",
  description: "Talk to the Coops sales team about pricing and getting your contact center set up.",
  alternates: { canonical: "/contact-sales" },
};

export default function ContactSalesPage() {
  return (
    <MarketingPageShell locale="en" page="demo">
      <ProseHeader
        eyebrow="Talk to sales"
        title="Talk to our sales team"
        lead="Tell us about your contact center and how many calls you handle. Our sales team will reply within one working day with pricing and next steps."
      />
      <div className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
        <DemoForm />
      </div>
    </MarketingPageShell>
  );
}
