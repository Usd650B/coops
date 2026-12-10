import "server-only";
import {
  PaymentProviderError,
  type Checkout,
  type CheckoutInput,
  type PaymentProvider,
  type Verification,
  type VerifyInput,
} from "./types";

/**
 * DPO Pay (3G Direct Pay) XML API v6, hosted payment page.
 * createToken → redirect the payer to the payment page → verifyToken on return, on DPO's push
 * notification and from the reconciliation job. Sandbox accounts use the same host with
 * sandbox company tokens.
 */

export type DpoConfig = {
  companyToken: string;
  serviceType: string;
  apiUrl: string;
  paymentUrl: string; // the TransToken is appended
};

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

/** Reads one element's text from a flat XML response. */
export function xmlTag(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!m) return null;
  return m[1]!
    .replace(/^<!\[CDATA\[|\]\]>$/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/** "YYYY/MM/DD HH:MM" in UTC, the ServiceDate format DPO expects. */
export function dpoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function createTokenXml(cfg: DpoConfig, input: CheckoutInput, now = new Date()): string {
  const [first, ...rest] = input.customer.name.trim().split(/\s+/);
  const amount = input.currency === "TZS" ? input.amount.toFixed(0) : input.amount.toFixed(2);
  return `<?xml version="1.0" encoding="utf-8"?>
<API3G>
<CompanyToken>${escapeXml(cfg.companyToken)}</CompanyToken>
<Request>createToken</Request>
<Transaction>
<PaymentAmount>${amount}</PaymentAmount>
<PaymentCurrency>${input.currency}</PaymentCurrency>
<CompanyRef>${escapeXml(input.paymentId)}</CompanyRef>
<RedirectURL>${escapeXml(input.returnUrl)}</RedirectURL>
<BackURL>${escapeXml(input.cancelUrl)}</BackURL>
<CompanyRefUnique>1</CompanyRefUnique>
<PTL>48</PTL>
<customerEmail>${escapeXml(input.customer.email)}</customerEmail>
<customerFirstName>${escapeXml(first ?? "")}</customerFirstName>
<customerLastName>${escapeXml(rest.join(" "))}</customerLastName>
</Transaction>
<Services>
<Service>
<ServiceType>${escapeXml(cfg.serviceType)}</ServiceType>
<ServiceDescription>${escapeXml(input.description)}</ServiceDescription>
<ServiceDate>${dpoDate(now)}</ServiceDate>
</Service>
</Services>
</API3G>`;
}

export function verifyTokenXml(cfg: DpoConfig, token: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<API3G>
<CompanyToken>${escapeXml(cfg.companyToken)}</CompanyToken>
<Request>verifyToken</Request>
<TransactionToken>${escapeXml(token)}</TransactionToken>
</API3G>`;
}

/** Maps a verifyToken response to our payment states. */
export function readVerifyResponse(xml: string): Verification {
  const result = xmlTag(xml, "Result") ?? "";
  const explanation = xmlTag(xml, "ResultExplanation") ?? "";
  const raw = {
    dpo_result: result,
    dpo_explanation: explanation,
    dpo_approval: xmlTag(xml, "TransactionApproval"),
  };
  switch (result) {
    case "000":
      return {
        status: "succeeded",
        amount: Number(xmlTag(xml, "TransactionAmount") ?? NaN),
        currency: (xmlTag(xml, "TransactionCurrency") ?? "").toUpperCase(),
        raw,
      };
    case "001": // authorized, not yet captured
    case "003": // pending bank
    case "005": // queued authorization
    case "007": // pending split payment
    case "900": // not paid yet
      return { status: "pending", raw };
    case "002":
      return { status: "failed", reason: "The amount paid didn't match the invoice. Contact support.", raw };
    case "901":
      return { status: "failed", reason: "The payment was declined.", raw };
    case "903":
      return { status: "cancelled", reason: "The payment time limit passed.", raw };
    case "904":
      return { status: "cancelled", reason: "The payment was cancelled.", raw };
    default:
      throw new PaymentProviderError(`DPO verifyToken failed: ${result} ${explanation}`.trim(), false);
  }
}

async function post(cfg: DpoConfig, body: string): Promise<string> {
  const res = await fetch(cfg.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (!res.ok) throw new PaymentProviderError(`DPO returned HTTP ${res.status}`, res.status >= 500);
  return text;
}

export function dpoProvider(cfg: DpoConfig): PaymentProvider {
  return {
    id: "dpo",
    label: "DPO Pay (card or mobile money)",
    currencies: ["USD", "TZS"],
    async createCheckout(input: CheckoutInput): Promise<Checkout> {
      const xml = await post(cfg, createTokenXml(cfg, input));
      const result = xmlTag(xml, "Result");
      const token = xmlTag(xml, "TransToken");
      if (result !== "000" || !token) {
        throw new PaymentProviderError(
          `DPO createToken failed: ${result ?? "?"} ${xmlTag(xml, "ResultExplanation") ?? ""}`.trim(),
          false,
        );
      }
      return {
        providerRef: token,
        checkoutUrl: `${cfg.paymentUrl}${encodeURIComponent(token)}`,
        raw: { dpo_trans_ref: xmlTag(xml, "TransRef") },
      };
    },
    async verify(payment: VerifyInput): Promise<Verification> {
      if (!payment.providerRef) return { status: "pending", raw: {} };
      return readVerifyResponse(await post(cfg, verifyTokenXml(cfg, payment.providerRef)));
    },
  };
}
