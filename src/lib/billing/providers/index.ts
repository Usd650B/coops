import "server-only";
import { serverEnv } from "@/lib/env";
import type { PaymentProviderId } from "@/lib/supabase/database.types";
import { dpoProvider } from "./dpo";
import { flutterwaveProvider } from "./flutterwave";
import type { PaymentProvider, Verification } from "./types";

export * from "./types";

const DEFAULT_DPO_API = "https://secure.3gdirectpay.com/API/v6/";
const DEFAULT_DPO_PAY = "https://secure.3gdirectpay.com/payv2.php?ID=";

/**
 * Development-only stand-in for a hosted checkout, so the payment flow can be exercised without
 * provider accounts. Never available in production.
 */
function testProvider(siteUrl: string): PaymentProvider {
  return {
    id: "test",
    label: "Test payment (development only)",
    currencies: ["USD", "TZS"],
    async createCheckout(input) {
      return {
        providerRef: input.paymentId,
        checkoutUrl: `${siteUrl}/billing/test-checkout/${input.paymentId}`,
        raw: {},
      };
    },
    async verify(payment): Promise<Verification> {
      const outcome = payment.raw.test_outcome;
      if (outcome === "paid")
        return { status: "succeeded", amount: payment.amount, currency: payment.currency, raw: {} };
      if (outcome === "declined") return { status: "failed", reason: "The payment was declined.", raw: {} };
      return { status: "pending", raw: {} };
    },
  };
}

/** Providers with credentials configured, the PAYMENT_PROVIDER choice first. */
export function availableProviders(): PaymentProvider[] {
  const env = serverEnv();
  const out: PaymentProvider[] = [];
  if (env.DPO_COMPANY_TOKEN && env.DPO_SERVICE_TYPE) {
    out.push(
      dpoProvider({
        companyToken: env.DPO_COMPANY_TOKEN,
        serviceType: env.DPO_SERVICE_TYPE,
        apiUrl: env.DPO_API_URL || DEFAULT_DPO_API,
        paymentUrl: env.DPO_PAYMENT_URL || DEFAULT_DPO_PAY,
      }),
    );
  }
  if (env.FLUTTERWAVE_SECRET_KEY) out.push(flutterwaveProvider({ secretKey: env.FLUTTERWAVE_SECRET_KEY }));
  out.sort((a, b) => Number(b.id === env.PAYMENT_PROVIDER) - Number(a.id === env.PAYMENT_PROVIDER));
  if (env.NODE_ENV !== "production") out.push(testProvider(process.env.NEXT_PUBLIC_SITE_URL ?? ""));
  return out;
}

export function providerFor(id: PaymentProviderId): PaymentProvider | null {
  return availableProviders().find((p) => p.id === id) ?? null;
}
