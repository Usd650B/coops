import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  PaymentProviderError,
  type Checkout,
  type CheckoutInput,
  type PaymentProvider,
  type Verification,
  type VerifyInput,
} from "./types";

/**
 * Flutterwave v3 Standard (hosted checkout), secret-key auth.
 * POST /v3/payments → redirect to data.link → verify by our tx_ref (the payment id).
 */

const API = "https://api.flutterwave.com/v3";

export type FlutterwaveConfig = { secretKey: string };

type FlwVerify = {
  status?: string;
  message?: string;
  data?: { id?: number; tx_ref?: string; status?: string; amount?: number; currency?: string; flw_ref?: string };
};

export function readFlutterwaveVerify(body: FlwVerify, expectedRef: string): Verification {
  const d = body.data;
  if (body.status !== "success" || !d) {
    // No transaction yet for this reference: the payer hasn't finished checkout.
    return { status: "pending", raw: { flw_message: body.message ?? null } };
  }
  const raw = { flw_id: d.id ?? null, flw_ref: d.flw_ref ?? null, flw_status: d.status ?? null };
  if (d.tx_ref !== expectedRef) {
    return { status: "failed", reason: "The provider returned a different payment.", raw };
  }
  switch (d.status) {
    case "successful":
      return { status: "succeeded", amount: Number(d.amount), currency: String(d.currency ?? "").toUpperCase(), raw };
    case "failed":
      return { status: "failed", reason: "The payment was declined.", raw };
    case "cancelled":
      return { status: "cancelled", reason: "The payment was cancelled.", raw };
    default:
      return { status: "pending", raw };
  }
}

/**
 * Webhook authenticity: Flutterwave sends the dashboard's secret hash as `verif-hash` (v3), or an
 * HMAC-SHA256 of the body keyed by it, base64, as `flutterwave-signature`. Either is accepted;
 * the payment is then verified with the API before anything is marked paid.
 */
export function flutterwaveWebhookAuthentic(
  headers: { verifHash: string | null; signature: string | null },
  rawBody: string,
  secretHash: string,
): boolean {
  const same = (a: string, b: string) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
  };
  if (!secretHash) return false;
  if (headers.verifHash && same(headers.verifHash, secretHash)) return true;
  if (headers.signature) {
    const expected = createHmac("sha256", secretHash).update(rawBody).digest("base64");
    return same(headers.signature, expected);
  }
  return false;
}

export function flutterwaveProvider(cfg: FlutterwaveConfig): PaymentProvider {
  const auth = { Authorization: `Bearer ${cfg.secretKey}` };
  return {
    id: "flutterwave",
    label: "Flutterwave (card or mobile money)",
    currencies: ["USD", "TZS"],
    async createCheckout(input: CheckoutInput): Promise<Checkout> {
      const res = await fetch(`${API}/payments`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({
          tx_ref: input.paymentId,
          amount: input.currency === "TZS" ? Math.round(input.amount) : input.amount,
          currency: input.currency,
          redirect_url: input.returnUrl,
          customer: { email: input.customer.email, name: input.customer.name },
          customizations: { title: "Coops", description: input.description },
          meta: { invoice: input.invoiceNumber },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string; data?: { link?: string } };
      if (!res.ok || body.status !== "success" || !body.data?.link) {
        throw new PaymentProviderError(`Flutterwave checkout failed: ${body.message ?? res.status}`, res.status >= 500);
      }
      return { providerRef: input.paymentId, checkoutUrl: body.data.link, raw: {} };
    },
    async verify(payment: VerifyInput): Promise<Verification> {
      const res = await fetch(`${API}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(payment.id)}`, {
        headers: auth,
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status >= 500) throw new PaymentProviderError(`Flutterwave returned HTTP ${res.status}`);
      if (res.status === 401 || res.status === 403)
        throw new PaymentProviderError("Flutterwave rejected the secret key", false);
      return readFlutterwaveVerify((await res.json().catch(() => ({}))) as FlwVerify, payment.id);
    },
  };
}
