import { NextResponse, type NextRequest } from "next/server";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { xmlTag } from "@/lib/billing/providers/dpo";
import { verifyPayment } from "@/lib/billing/service";

const OK = `<?xml version="1.0" encoding="utf-8"?><API3G><Response>OK</Response></API3G>`;

/**
 * DPO push payment notification (configured on the DPO merchant account). DPO does not sign
 * these, so the body is only used to find the payment, which is then verified with verifyToken.
 */
export async function POST(request: NextRequest) {
  const xml = (await request.text()).slice(0, 64_000);
  const token = xmlTag(xml, "TransactionToken");
  if (token && /^[A-Za-z0-9-]{8,100}$/.test(token)) {
    const { data: payment } = await createAdminClient()
      .from("payments")
      .select("id")
      .eq("provider", "dpo")
      .eq("provider_ref", token)
      .maybeSingle();
    if (payment) {
      const fresh = await verifyPayment(payment.id);
      logger.info("billing.webhook", { provider: "dpo", payment_id: payment.id, status: fresh?.status });
    }
  }
  return new NextResponse(OK, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
