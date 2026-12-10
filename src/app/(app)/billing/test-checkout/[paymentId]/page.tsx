import { notFound } from "next/navigation";
import { z } from "zod";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { Button } from "@/components/ui/button";
import { completeTestCheckout } from "@/app/(app)/billing-actions";
import { money } from "@/lib/billing/format";

export const metadata = { title: "Test checkout", robots: { index: false } };

/** Development-only stand-in for a provider's hosted checkout page. */
export default async function TestCheckoutPage({ params }: { params: Promise<{ paymentId: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { paymentId } = await params;
  if (!z.string().uuid().safeParse(paymentId).success) notFound();
  await requireUser();
  const { data: payment } = await createAdminClient()
    .from("payments")
    .select("id, org_id, amount, currency, status, provider, invoice:invoices(number)")
    .eq("id", paymentId)
    .maybeSingle();
  if (!payment || payment.provider !== "test") notFound();
  const membership = (await getMemberships()).find((m) => m.organization.id === payment.org_id);
  if (!membership || !can(membership.role, "billing.manage")) notFound();
  const invoice = payment.invoice as unknown as { number: string } | null;

  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-6 px-6">
      <div className="rounded-xl border border-dashed p-6">
        <p className="text-muted-foreground font-mono text-xs uppercase">Test payment provider · development only</p>
        <h1 className="mt-3 text-2xl font-semibold">{money(Number(payment.amount), payment.currency)}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Coops invoice {invoice?.number ?? ""} · {membership.organization.name}
        </p>
        {payment.status !== "pending" ? (
          <p className="mt-4 text-sm">This payment is already {payment.status}.</p>
        ) : (
          <form action={completeTestCheckout} className="mt-6 flex flex-wrap gap-2">
            <input type="hidden" name="paymentId" value={payment.id} />
            <Button type="submit" name="outcome" value="paid">
              Pay (simulated)
            </Button>
            <Button type="submit" name="outcome" value="declined" variant="outline">
              Decline
            </Button>
            <Button type="submit" name="outcome" value="back" variant="ghost">
              Go back
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
