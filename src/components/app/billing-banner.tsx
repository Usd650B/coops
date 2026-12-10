import Link from "next/link";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import type { OrgRole } from "@/lib/supabase/database.types";

/** Shown to owners and admins when the pilot is nearly used up or an invoice is overdue. */
export async function BillingBanner({ orgId, slug, role }: { orgId: string; slug: string; role: OrgRole }) {
  if (!can(role, "billing.view")) return null;
  const supabase = await createClient();
  const { data: sub } = await supabase.from("subscriptions").select("status").eq("org_id", orgId).maybeSingle();
  if (!sub) return null;

  let text: string | null = null;
  let urgent = false;
  if (sub.status === "pilot") {
    const [{ data: settings }, { count }] = await Promise.all([
      supabase.from("pricing_settings").select("free_pilot_calls").single(),
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("org_id", orgId)
        .eq("audited", true)
        .not("status", "in", "(failed,uploading)"),
    ]);
    const free = settings?.free_pilot_calls ?? 0;
    const used = count ?? 0;
    if (used >= free) {
      text = `Your ${free} free pilot calls are used, so new calls aren't being audited.`;
      urgent = true;
    } else if (used >= free * 0.8) {
      text = `${free - used} of your ${free} free pilot calls left.`;
    }
  } else if (sub.status === "past_due") {
    text = "An invoice is overdue. Pay it to keep calls being audited.";
  } else if (sub.status === "suspended") {
    text = "Auditing is paused because an invoice is overdue.";
    urgent = true;
  }
  if (!text) return null;

  return (
    <div
      role="status"
      className={
        urgent
          ? "border-review bg-review-soft flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-6 py-2 text-sm lg:px-10"
          : "bg-muted flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-6 py-2 text-sm lg:px-10"
      }
    >
      <span>{text}</span>
      <Link href={`/app/${slug}/settings/billing`} className="font-medium underline underline-offset-4">
        {sub.status === "pilot" ? (can(role, "billing.manage") ? "Set up billing" : "See billing") : "Go to billing"}
      </Link>
    </div>
  );
}
