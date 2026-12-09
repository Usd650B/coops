import type { Metadata } from "next";
import { MarketingPageShell, ProseHeader } from "@/components/marketing/page-shell";
import { DemoForm } from "./demo-form";

export const metadata: Metadata = {
  title: "Book a demo",
  description: "See Coops score your own calls against your own scorecard.",
  alternates: { canonical: "/demo" },
};

export default function DemoPage() {
  return (
    <MarketingPageShell locale="en" page="demo">
      <ProseHeader
        eyebrow="Book a demo"
        title="See your own calls scored"
        lead="Tell us a little about your contact center. We'll set up a short call and, if you like, score a sample of your recordings on your own scorecard."
      />
      <div className="mx-auto max-w-3xl px-5 pb-24 sm:px-8">
        <DemoForm />
      </div>
    </MarketingPageShell>
  );
}
