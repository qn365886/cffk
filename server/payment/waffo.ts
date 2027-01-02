import type { WaffoConfig } from "@/lib/config-schemas";
import type { PaymentAdapter, PaymentNotifyResult } from "./types";

// Waffo Pancake adapter (docs.waffo.ai, verified 2027-01-01).
//
// Request signing (official authentication page, manual integration):
//   canonicalRequest = METHOD + "\n" + PATH + "\n" + TIMESTAMP + "\n" + SHA256_BASE64(BODY)
//   X-Signature = Base64(RSA-SHA256(canonicalRequest, privateKey))
// Headers: X-Merchant-Id (MER_xxx), X-Timestamp (unix seconds), X-Signature.
// Timestamp window: at most 5 minutes behind / 1 minute ahead of server time.
//
// Webhook verification: header `X-Waffo-Signature: t=<unix ms>,v1=<base64>`,
// RSA-SHA256 over `${t}.${rawBody}` with the platform public key for the
// environment (test/prod key pairs are fixed per environment, shared by all
// stores; the prod public key is copied from Dashboard Settings -> Webhooks).
// Retries carry the original timestamp, so signatures up to 45 minutes old
// must be accepted.
//
// Currency rule: CNY-priced orders can only be paid with WeChat Pay / Alipay;
// card, Apple Pay and Google Pay require USD (or another supported currency).
// This store only has card/Apple Pay/Google Pay approved, so checkout is
// always created in USD and order amounts are USD minor units (cents).

const WAFFO_API_BASE = "https://api.waffo.ai";
const CREATE_SESSION_PATH = "/v1/actions/checkout/create-session";
const GRAPHQL_PATH = "/v1/graphql";
// Webhook retries reuse the first attempt's timestamp (official docs: allow
// up to 45 minutes old, up to 1 minute ahead).
const WEBHOOK_MAX_AGE_MS = 45 * 60 * 1000;
const WEBHOOK_MAX_FUTURE_MS = 60 * 1000;

function base64Bytes(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function base64(value: ArrayBuffer | Uint8Array) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function pemBody(value: string) {
  return value
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
}

function derLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

function derWrap(tag: number, content: Uint8Array): Uint8Array {
  return Uint8Array.from([tag, ...derLength(content.length), ...content]);
}

// Waffo's dashboard examples show an RSA PRIVATE KEY (PKCS#1) PEM, which
// WebCrypto cannot import directly. Wrap it into an unencrypted PKCS#8
// structure: SEQUENCE { INTEGER 0, SEQUENCE { OID rsaEncryption, NULL },
// OCTET STRING(pkcs1) }.
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const version = Uint8Array.from([0x02, 0x01, 0x00]);
  const algorithm = derWrap(0x30, Uint8Array.from([
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, // OID 1.2.840.113549.1.1.1
    0x05, 0x00, // NULL
  ]));
  const privateKey = derWrap(0x04, pkcs1);
  const content = Uint8Array.from([...version, ...algorithm, ...privateKey]);
  return derWrap(0x30, content);
}

async function importPrivateKey(pem: string) {
  const normalized = pem.replace(/\\n/g, "\n").trim();
  if (/-----BEGIN PUBLIC KEY-----/.test(normalized)) throw new Error("WAFFO_PRIVATE_KEY_PUBLIC_KEY");
  const der = base64Bytes(pemBody(normalized));
  const pkcs8 = /-----BEGIN RSA PRIVATE KEY-----/.test(normalized) ? pkcs1ToPkcs8(der) : der;
  return crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

async function importPublicKey(pem: string) {
  const der = base64Bytes(pemBody(pem));
  return crypto.subtle.importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

/** Canonical request string per the official manual-signing algorithm. */
export async function waffoCanonicalRequest(method: string, path: string, timestamp: string, body: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return `${method}\n${path}\n${timestamp}\n${base64(digest)}`;
}

async function signedPost(config: WaffoConfig, path: string, body: string) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const canonical = await waffoCanonicalRequest("POST", path, timestamp, body);
  const privateKey = await importPrivateKey(config.privateKey);
  const signature = base64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(canonical)));
  return fetch(`${WAFFO_API_BASE}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Merchant-Id": config.merchantId,
      "X-Timestamp": timestamp,
      "X-Signature": signature,
      "X-Environment": config.environment ?? "prod",
      "X-Context-Environment": config.environment ?? "prod",
    },
    body,
    signal: AbortSignal.timeout(10_000),
    redirect: "manual",
  });
}

async function readJsonObject(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const value = JSON.parse(await response.text()) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** USD minor units (cents) -> display-format string, e.g. 199 -> "1.99". */
export function minorToDisplay(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error("WAFFO_AMOUNT_INVALID");
  return `${Math.floor(amountMinor / 100)}.${String(amountMinor % 100).padStart(2, "0")}`;
}

/** Display-format string/number ("29.00") -> minor units; undefined if unparsable. */
export function displayToMinor(value: unknown): number | undefined {
  const text = typeof value === "number" && Number.isFinite(value) ? value.toFixed(2)
    : typeof value === "string" ? value.trim() : "";
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return undefined;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : undefined;
}

function result(values: Partial<PaymentNotifyResult> & Pick<PaymentNotifyResult, "verified" | "status" | "message">): PaymentNotifyResult {
  return { provider: "WAFFO", ...values };
}

type WaffoWebhookEvent = {
  eventType?: unknown;
  data?: Record<string, unknown>;
};

export function createWaffoAdapter(config: WaffoConfig): PaymentAdapter {
  return {
    create: async (input) => {
      const productId = input.productSkuId === undefined ? undefined : config.productMap[String(input.productSkuId)];
      if (!productId) throw new Error("WAFFO_PRODUCT_NOT_MAPPED");
      const quantity = input.quantity ?? 1;
      const body: Record<string, unknown> = {
        productId,
        currency: "USD",
        orderMerchantExternalId: input.orderNo,
        successUrl: input.returnUrl,
        language: "zh-Hans",
        includePaymentMethods: input.channel && ["card", "applepay", "googlepay"].includes(input.channel) ? [input.channel] : ["card", "applepay", "googlepay"],
        metadata: { orderNo: input.orderNo, productSkuId: String(input.productSkuId), quantity: String(quantity) },
      };
      if (input.buyerEmail && input.buyerEmail.length <= 64) body.buyerEmail = input.buyerEmail;
      // A checkout session buys one unit of the mapped product, so multi-unit
      // orders override the price with the order total. taxIncluded keeps the
      // charged total equal to the order amount the callback is checked
      // against; taxCategory uses the documented digital-goods category.
      // Always pin the checkout total to the site order amount (quantity,
      // coupons and tax settings must not drift from the callback check).
      body.priceSnapshot = { amount: minorToDisplay(input.amount), taxIncluded: true, taxCategory: "digital_goods" };
      const response = await signedPost(config, CREATE_SESSION_PATH, JSON.stringify(body));
      const payload = await readJsonObject(response);
      // Actions API may wrap the result ({ data: {...} }) and can return
      // HTTP 200 with an errors array; unwrap both shapes.
      const nested = payload?.data ?? payload?.result;
      const data = (nested && typeof nested === "object" && !Array.isArray(nested) ? nested : payload) as Record<string, unknown> | null;
      const checkoutUrl = data?.checkoutUrl;
      const sessionId = data?.sessionId;
      if (!response.ok || typeof checkoutUrl !== "string" || !checkoutUrl || typeof sessionId !== "string" || !sessionId) {
        const errors = Array.isArray(payload?.errors) ? payload.errors : [];
        const first = errors[0] as Record<string, unknown> | undefined;
        const detail = typeof first?.message === "string" ? first.message
          : typeof payload?.message === "string" ? payload.message
          : typeof data?.message === "string" ? data.message : "";
        const suffix = detail ? `_${detail.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 120)}` : "";
        throw new Error(`WAFFO_CREATE_FAILED_HTTP_${response.status}${suffix}`);
      }
      return { mode: "redirect", url: checkoutUrl, paymentOrderNo: sessionId };
    },
    verify: async ({ rawBody = "", headers }) => {
      let event: WaffoWebhookEvent;
      try {
        event = JSON.parse(rawBody) as WaffoWebhookEvent;
      } catch {
        return result({ verified: false, status: "FAILED", message: "WAFFO_INVALID_JSON" });
      }
      if (typeof event?.eventType !== "string" || !event.eventType.trim()) {
        return result({ verified: false, status: "FAILED", message: "WAFFO_INVALID_EVENT" });
      }
      const verified = await verifyWebhookSignature(rawBody, headers?.get("X-Waffo-Signature") ?? "", config.webhookPublicKey);
      if (event.eventType !== "order.completed") {
        // refund.succeeded / refund.failed / dispute.* etc. only need an
        // acknowledgement once verified; they never mark an order paid.
        const data = event.data ?? {};
        return result({
          verified,
          orderNo: typeof data.orderMerchantExternalId === "string" ? data.orderMerchantExternalId : undefined,
          paymentOrderNo: typeof data.paymentId === "string" ? data.paymentId : undefined,
          status: "PENDING",
          message: "WAFFO_EVENT_IGNORED",
        });
      }
      const data = event.data ?? {};
      const listPrice = data.listPrice && typeof data.listPrice === "object" && !Array.isArray(data.listPrice)
        ? data.listPrice as Record<string, unknown> : undefined;
      const amount = displayToMinor(data.chargedAmount) ?? displayToMinor(listPrice?.total);
      const paid = data.paymentStatus === "succeeded" && (data.orderStatus === undefined || data.orderStatus === "completed");
      return result({
        verified,
        orderNo: typeof data.orderMerchantExternalId === "string" ? data.orderMerchantExternalId : undefined,
        paymentOrderNo: typeof data.paymentId === "string" ? data.paymentId : undefined,
        amount,
        currency: typeof data.currency === "string" ? data.currency.toUpperCase() : undefined,
        status: paid ? "PAID" : "PENDING",
        message: paid ? "WAFFO_CALLBACK" : "WAFFO_PAYMENT_PENDING",
      });
    },
    query: async ({ orderNo }) => {
      // payments(filter: orderMerchantExternalId) needs no storeId, unlike
      // onetimeOrders. A failed/empty lookup stays unverified PENDING, the
      // same semantics as the Stripe/HashPay query paths.
      const query = `query($ref: String!) {
        payments(filter: { orderMerchantExternalId: { eq: $ref } }, limit: 10) {
          id orderId status refundStatus orderMerchantExternalId
          snapshotAmountDetails { total currency }
        }
      }`;
      try {
        const response = await signedPost(config, GRAPHQL_PATH, JSON.stringify({ query, variables: { ref: orderNo } }));
        const body = await readJsonObject(response);
        const data = body?.data as { payments?: unknown } | undefined;
        const payments = Array.isArray(data?.payments) ? data.payments as Array<Record<string, unknown>> : [];
        const succeeded = payments.find((payment) => payment.status === "succeeded" && payment.orderMerchantExternalId === orderNo);
        if (!response.ok || !succeeded) {
          return result({ verified: false, orderNo, status: "PENDING", message: "WAFFO_QUERY_NOT_PAID" });
        }
        const details = succeeded.snapshotAmountDetails && typeof succeeded.snapshotAmountDetails === "object" && !Array.isArray(succeeded.snapshotAmountDetails)
          ? succeeded.snapshotAmountDetails as Record<string, unknown> : undefined;
        return result({
          verified: true,
          orderNo,
          paymentOrderNo: typeof succeeded.id === "string" ? succeeded.id : undefined,
          amount: displayToMinor(details?.total),
          currency: typeof details?.currency === "string" ? details.currency.toUpperCase() : "USD",
          status: "PAID",
          message: "WAFFO_QUERY",
        });
      } catch {
        return result({ verified: false, orderNo, status: "PENDING", message: "WAFFO_QUERY_FAILED" });
      }
    },
  };
}

export async function verifyWebhookSignature(rawBody: string, signatureHeader: string, publicKeyPem: string): Promise<boolean> {
  const parts = signatureHeader.split(",").map((part) => part.trim().split("=", 2)).filter(([key, value]) => key && value);
  const timestamp = parts.find(([key]) => key === "t")?.[1];
  const signature = parts.find(([key]) => key === "v1")?.[1];
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  const age = Date.now() - Number(timestamp);
  if (age > WEBHOOK_MAX_AGE_MS || age < -WEBHOOK_MAX_FUTURE_MS) return false;
  try {
    const publicKey = await importPublicKey(publicKeyPem);
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64Bytes(signature),
      new TextEncoder().encode(`${timestamp}.${rawBody}`),
    );
  } catch {
    return false;
  }
}
