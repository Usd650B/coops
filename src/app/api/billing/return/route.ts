import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyPayment } from "@/lib/billing/service";

/**
 * Where the hosted checkout sends the payer back. The query string is not trusted: the payment
 * is checked with the provider, then the payer lands on the invoice page.
 */
export async function GET(request: NextRequest) {
  const id = z.string().uuid().safeParse(request.nextUrl.searchParams.get("payment"));
  const home = new URL("/app", request.nextUrl.origin);
  if (!id.success) return NextResponse.redirect(home);

  const payment = await verifyPayment(id.data, {
    cancelledByPayer: request.nextUrl.searchParams.get("cancelled") === "1",
  });
  if (!payment) return NextResponse.redirect(home);
  const { data: org } = await createAdminClient()
    .from("organizations")
    .select("slug")
    .eq("id", payment.org_id)
    .single();
  if (!org) return NextResponse.redirect(home);
  const target = new URL(`/app/${org.slug}/settings/billing/invoices/${payment.invoice_id}`, request.nextUrl.origin);
  target.searchParams.set("payment", payment.status);
  return NextResponse.redirect(target);
}
