import { AdminHeader, StatusPill, adminDateTime } from "@/components/admin/ui";
import { createClient } from "@/lib/supabase/server";
import { PricingForm } from "./pricing-form";

export const metadata = { title: "Pricing" };

export default async function AdminPricingPage() {
  const supabase = await createClient();
  const [{ data: settings }, { data: tiers }] = await Promise.all([
    supabase.from("pricing_settings").select("*").eq("id", true).single(),
    supabase.from("pricing_tiers").select("min_calls, band_rates_usd").order("min_calls"),
  ]);
  if (!settings) return <p className="text-alert">Pricing settings not found.</p>;
  return (
    <>
      <AdminHeader
        title="Pricing"
        description={
          settings.is_draft
            ? "These are draft values, and the pricing page shows a draft notice. Saving confirms them and removes the notice."
            : `What the pricing page and invoices use. Last saved ${adminDateTime(settings.updated_at)}.`
        }
        actions={settings.is_draft ? <StatusPill tone="review">Draft</StatusPill> : <StatusPill tone="pass">Published</StatusPill>}
      />
      <PricingForm
        settings={settings}
        tiers={(tiers ?? []).map((t) => ({ min_calls: t.min_calls, band_rates_usd: (t.band_rates_usd ?? []).map(Number) }))}
      />
    </>
  );
}
