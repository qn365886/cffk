// @ts-expect-error Tests run with Bun, while this project intentionally omits Bun's global type package.
import { describe, expect, test } from "bun:test";
import { parseWaffoConfig, type WaffoConfig } from "../../lib/config-schemas";
import {
  createWaffoAdapter,
  displayToMinor,
  minorToDisplay,
  pkcs1ToPkcs8,
  verifyWebhookSignature,
  waffoCanonicalRequest,
} from "../../server/payment/waffo";

function pem(label: string, der: ArrayBuffer) {
  const base64 = btoa(String.fromCharCode(...new Uint8Array(der)));
  const lines = base64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const privateKey = pem("PRIVATE KEY", await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicKey = pem("PUBLIC KEY", await crypto.subtle.exportKey("spki", pair.publicKey));
  return { pair, privateKey, publicKey };
}

function configWith(privateKey: string, webhookPublicKey: string): WaffoConfig {
  return {
    schemaVersion: 1,
    merchantId: "MER_test",
    privateKey,
    webhookPublicKey,
    productMap: { "5": "PROD_abc123" },
    notifyUrl: "https://365886.xyz/api/payments/waffo/notify",
    returnUrl: "https://365886.xyz/payment-result",
  };
}

async function signWebhook(privateKey: CryptoKey, rawBody: string, timestamp = Date.now()) {
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  );
  const base64 = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return `t=${timestamp},v1=${base64}`;
}

describe("waffo amounts", () => {
  test("minor <-> display round trip", () => {
    expect(minorToDisplay(199)).toBe("1.99");
    expect(minorToDisplay(1200)).toBe("12.00");
    expect(minorToDisplay(5)).toBe("0.05");
    expect(displayToMinor("29.00")).toBe(2900);
    expect(displayToMinor("1.99")).toBe(199);
    expect(displayToMinor("12")).toBe(1200);
    expect(displayToMinor(4.99)).toBe(499);
    expect(displayToMinor("abc")).toBeUndefined();
    expect(displayToMinor("-1.00")).toBeUndefined();
    expect(displayToMinor(undefined)).toBeUndefined();
  });
});

describe("waffo config", () => {
  test("parses productMap JSON text and rejects bad mappings", () => {
    const parsed = parseWaffoConfig(JSON.stringify({
      schemaVersion: 1,
      merchantId: "MER_test",
      privateKey: "pem",
      webhookPublicKey: "pem",
      productMap: '{"5":"PROD_abc123"}',
      notifyUrl: "https://365886.xyz/api/payments/waffo/notify",
      returnUrl: "https://365886.xyz/payment-result",
    }));
    expect(parsed.productMap).toEqual({ "5": "PROD_abc123" });
    expect(() => parseWaffoConfig(JSON.stringify({ ...parsed, productMap: '{"5":"not-a-product"}' }))).toThrow();
    expect(() => parseWaffoConfig(JSON.stringify({ ...parsed, productMap: "{}" }))).toThrow();
    expect(() => parseWaffoConfig(JSON.stringify({ ...parsed, productMap: "not json" }))).toThrow();
  });
});

describe("waffo signing", () => {
  test("canonical request matches the official format and verifies", async () => {
    const { pair } = await generateKeys();
    const body = JSON.stringify({ productId: "PROD_abc123", currency: "USD" });
    const canonical = await waffoCanonicalRequest("POST", "/v1/actions/checkout/create-session", "1705312200", body);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
    const expectedHash = btoa(String.fromCharCode(...new Uint8Array(digest)));
    expect(canonical).toBe(`POST\n/v1/actions/checkout/create-session\n1705312200\n${expectedHash}`);
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(canonical));
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, signature, new TextEncoder().encode(canonical))).toBe(true);
  });

  test("pkcs1 wrapper produces an importable pkcs8 key", async () => {
    // Waffo dashboard examples show an RSA PRIVATE KEY (PKCS#1) PEM.
    const { generateKeyPairSync } = await import("node:crypto");
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pkcs1 = privateKey.export({ type: "pkcs1", format: "der" }) as Buffer;
    const wrapped = pkcs1ToPkcs8(new Uint8Array(pkcs1));
    const key = await crypto.subtle.importKey("pkcs8", wrapped, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode("hello"));
    const spki = publicKey.export({ type: "spki", format: "der" }) as Buffer;
    const pub = await crypto.subtle.importKey("spki", new Uint8Array(spki), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pub, signature, new TextEncoder().encode("hello"))).toBe(true);
  });
});

describe("waffo adapter", () => {
  test("create throws WAFFO_PRODUCT_NOT_MAPPED for unmapped SKU", async () => {
    const { privateKey, publicKey } = await generateKeys();
    const adapter = createWaffoAdapter(configWith(privateKey, publicKey));
    await expect(adapter.create({
      orderNo: "ORD1", amount: 199, subject: "Order ORD1",
      notifyUrl: "https://365886.xyz/api/payments/waffo/notify",
      returnUrl: "https://365886.xyz/payment-result?orderNo=ORD1",
      productSkuId: 999, quantity: 1,
    })).rejects.toThrow("WAFFO_PRODUCT_NOT_MAPPED");
  });

  test("verify accepts a signed order.completed webhook", async () => {
    const { pair, privateKey, publicKey } = await generateKeys();
    const adapter = createWaffoAdapter(configWith(privateKey, publicKey));
    const rawBody = JSON.stringify({
      id: "evt_1", eventType: "order.completed", mode: "prod",
      data: {
        orderId: "ORD_waffo1", orderStatus: "completed", paymentId: "PAY_1",
        paymentStatus: "succeeded", orderMerchantExternalId: "ORD1",
        currency: "usd", chargedAmount: "1.99", listPrice: { total: "1.99" },
      },
    });
    const headers = new Headers({ "X-Waffo-Signature": await signWebhook(pair.privateKey, rawBody) });
    const result = await adapter.verify({ payload: {}, rawBody, headers });
    expect(result).toMatchObject({
      provider: "WAFFO", verified: true, status: "PAID", message: "WAFFO_CALLBACK",
      orderNo: "ORD1", paymentOrderNo: "PAY_1", amount: 199, currency: "USD",
    });
  });

  test("verify rejects tampered body and stale timestamp", async () => {
    const { pair, privateKey, publicKey } = await generateKeys();
    const adapter = createWaffoAdapter(configWith(privateKey, publicKey));
    const rawBody = JSON.stringify({ eventType: "order.completed", data: { paymentStatus: "succeeded", orderMerchantExternalId: "ORD1", chargedAmount: "1.99" } });
    const good = await signWebhook(pair.privateKey, rawBody);
    const tampered = await adapter.verify({ payload: {}, rawBody: rawBody.replace("1.99", "0.01"), headers: new Headers({ "X-Waffo-Signature": good }) });
    expect(tampered.verified).toBe(false);
    const stale = await signWebhook(pair.privateKey, rawBody, Date.now() - 46 * 60 * 1000);
    expect(await verifyWebhookSignature(rawBody, stale, publicKey)).toBe(false);
  });

  test("refund events are acknowledged as ignored, never paid", async () => {
    const { pair, privateKey, publicKey } = await generateKeys();
    const adapter = createWaffoAdapter(configWith(privateKey, publicKey));
    const rawBody = JSON.stringify({
      eventType: "refund.succeeded",
      data: { orderMerchantExternalId: "ORD1", paymentId: "PAY_1", amount: "1.99" },
    });
    const headers = new Headers({ "X-Waffo-Signature": await signWebhook(pair.privateKey, rawBody) });
    const result = await adapter.verify({ payload: {}, rawBody, headers });
    expect(result).toMatchObject({ verified: true, status: "PENDING", message: "WAFFO_EVENT_IGNORED", orderNo: "ORD1" });
  });
});
