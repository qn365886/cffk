import type { Context, Hono } from "hono";
import { createDrizzleDb } from "@/database/drizzle";
import { fetchSubscriptionPayload, SubscriptionError, subscriptionUserinfoHeader } from "./service";
import QRCode from "qrcode";

type Bindings = Record<string, unknown> & { DB: D1Database };

const ERROR_MESSAGES: Record<string, string> = {
  SUBSCRIPTION_NOT_FOUND: "订阅不存在，请检查链接是否完整。",
  SUBSCRIPTION_SUSPENDED: "订阅已被停用，请联系 365shop 客服。",
  SUBSCRIPTION_EXPIRED: "订阅已过期，请回 365shop 续费后刷新。",
  SUBSCRIPTION_NOT_ACTIVE: "订阅尚未开通，请稍后再试。",
  SUBSCRIPTION_UPSTREAM_UNAVAILABLE: "节点服务暂时不可用，请稍后刷新订阅。",
  SUBSCRIPTION_UPSTREAM_FORMAT_UNSUPPORTED: "节点服务暂时不可用，请稍后刷新订阅。",
};

/**
 * Public buyer-facing subscription endpoint: GET /sub/:token
 * Returns the upstream configuration rewritten under the shop brand.
 * Registered before the Vike catch-all, outside session middleware;
 * the unguessable token is the credential.
 */
export function registerSubscriptionRoutes(app: Hono<{ Bindings: Bindings }>) {
  app.get("/sub/:token/qr.png", async (context: Context<{ Bindings: Bindings }>) => {
    const token = context.req.param("token") ?? "";
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) return context.text("not found", 404);
    const url = new URL(context.req.url);
    const subUrl = `${url.origin}/sub/${token}`;
    const png = await QRCode.toBuffer(subUrl, { width: 480, margin: 2 });
    return context.body(png as unknown as ArrayBuffer, 200, { "content-type": "image/png", "cache-control": "private, max-age=86400" });
  });
  app.get("/sub/:token", async (context: Context<{ Bindings: Bindings }>) => {
    const token = context.req.param("token") ?? "";
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) return context.text("订阅不存在，请检查链接是否完整。", 404);
    try {
      const payload = await fetchSubscriptionPayload(
        createDrizzleDb(context.env.DB),
        context.env,
        token,
        context.req.header("user-agent") ?? "",
      );
      const headers: Record<string, string> = {
        "content-type": payload.contentType,
        "content-disposition": 'attachment; filename="365shop"',
        "profile-title": `base64:${btoa("365shop")}`,
        "profile-update-interval": "12",
        "cache-control": "no-store",
      };
      const userinfo = subscriptionUserinfoHeader(payload);
      if (userinfo) headers["subscription-userinfo"] = userinfo;
      return context.body(payload.body, 200, headers);
    } catch (error) {
      if (error instanceof SubscriptionError) {
        return context.text(ERROR_MESSAGES[error.code] ?? "订阅暂时不可用，请稍后再试。", error.status as 403 | 404 | 500 | 502);
      }
      return context.text("订阅暂时不可用，请稍后再试。", 500);
    }
  });
}
