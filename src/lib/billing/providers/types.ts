import type { BillingCurrency, PaymentProviderId } from "@/lib/supabase/database.types";

export type CheckoutInput = {
  paymentId: string; // our reference at the provider
  invoiceNumber: string;
  amount: number;
  currency: BillingCurrency;
  description: string;
  customer: { email: string; name: string };
  returnUrl: string; // after paying
  cancelUrl: string; // when the payer backs out
};

export type Checkout = {
  providerRef: string;
  checkoutUrl: string;
  raw: Record<string, unknown>;
};

export type VerifyInput = {
  id: string;
  providerRef: string | null;
  amount: number;
  currency: BillingCurrency;
  raw: Record<string, unknown>;
};

export type Verification =
  | { status: "succeeded"; amount: number; currency: string; raw: Record<string, unknown> }
  | { status: "pending"; raw: Record<string, unknown> }
  | { status: "failed" | "cancelled"; reason: string; raw: Record<string, unknown> };

/** Hosted checkout: we never see card or mobile-money details. */
export interface PaymentProvider {
  id: Exclude<PaymentProviderId, "manual">;
  label: string;
  currencies: BillingCurrency[];
  createCheckout(input: CheckoutInput): Promise<Checkout>;
  /** Asks the provider for the payment's state. Webhooks and returns only trigger this. */
  verify(payment: VerifyInput): Promise<Verification>;
}

export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly retryable = true,
  ) {
    super(message);
    this.name = "PaymentProviderError";
  }
}
