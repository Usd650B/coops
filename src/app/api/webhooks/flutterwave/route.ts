import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { flutterwaveWebhookAuthentic } from "@/lib/billing/providers/flutterwave";
import { verifyPayment } from "@/lib/billing/service";

/** Flutterwave payment events. Only a nudge: the payment is verified with the API before it counts. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const secret = serverEnv().FLUTTERWAVE_WEBHOOK_HASH ?? "";
  const authentic = flutterwaveWebhookAuthentic(
    {
      verifHash: request.headers.get("verif-hash"),
      signature: request.headers.get("flutterwave-signature"),
    },
    raw,
    secret,
  );
  if (!authentic) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { data?: { tx_ref?: unknown; reference?: unknown } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  const ref = z.string().uuid().safeParse(body.data?.tx_ref ?? body.data?.reference);
  if (!ref.success) return NextResponse.json({ ok: true }); // not one of ours

  const { data: payment } = await createAdminClient()
    .from("payments")
    .select("id")
    .eq("id", ref.data)
    .eq("provider", "flutterwave")
    .maybeSingle();
  if (payment) {
    const fresh = await verifyPayment(payment.id);
    logger.info("billing.webhook", { provider: "flutterwave", payment_id: payment.id, status: fresh?.status });
  }
  return NextResponse.json({ ok: true });
}
