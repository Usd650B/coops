import { createClient } from "@/lib/supabase/server";
import { PricingForm } from "./pricing-form";

export const metadata = { title: "Pricing" };

export default async function AdminPricingPage() {
  const supabase = await createClient();
  const [{ data: settings }, { data: tiers }] = await Promise.all([
    supabase.from("pricing_settings").select("*").eq("id", true).single(),
    supabase.from("pricing_tiers").select("min_calls, price_per_call_usd").order("min_calls"),
  ]);
  if (!settings) return <p className="text-alert">Pricing settings not found.</p>;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pricing</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {settings.is_draft
            ? "These are draft values (a dev-only notice shows on the landing page). Saving confirms them and removes the notice."
            : `Last saved ${new Date(settings.updated_at).toLocaleString("en-GB")}.`}{" "}
          Plan names and feature lists live in the pricing_plans table.
        </p>
      </div>
      <PricingForm settings={settings} tiers={(tiers ?? []).map((t) => ({ min_calls: t.min_calls, price_per_call_usd: Number(t.price_per_call_usd) }))} />
    </div>
  );
}
