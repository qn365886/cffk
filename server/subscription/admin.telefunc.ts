import { telefuncAction } from "@/server/telefunc-action";
import { desc, eq } from "drizzle-orm";
import { order, subscriptionEntitlement } from "@/database/drizzle/schema";
import { appError } from "@/lib/app-error";
import { notifyOrderEmailEvents } from "@/server/email/order-events";
import { getSiteSettings } from "@/server/site/public-settings";
import { requireAdmin } from "@/server/telefunc-context";
import { encryptUpstreamUrl, generateSubscriptionToken, sha256Hex } from "./crypto";
import {
  clashProxyNames,
  collectUpstreamInfo,
  decodeBase64Subscription,
  isClashYaml,
  nodeNameFromUri,
  parseInfoNode,
} from "./rewrite";

export interface DeliverSubscriptionInput {
  orderId: number;
  upstreamUrl: string;
  /** Plan duration in days; null/omitted for one-time traffic packs. */
  durationDays?: number | null;
  /** Plan traffic quota in GB; null/omitted when unmetered. */
  trafficQuotaGB?: number | null;
  trafficReset?: "MONTHLY" | "NONE";
  /** Deliver even when upstream expiry/traffic look shorter than the plan. */
  force?: boolean;
}

async function probeUpstream(upstreamUrl: string) {
  const names = new Set<string>();
  let sawClash = false;
  let sawBase64 = false;
  for (const userAgent of ["ClashMeta/1.0", "v2rayN/6.0"]) {
    const response = await fetch(upstreamUrl, {
      headers: { "User-Agent": userAgent },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!response?.ok) continue;
    const text = await response.text();
    if (isClashYaml(text)) {
      sawClash = true;
      for (const name of clashProxyNames(text)) names.add(name);
    } else {
      const lines = decodeBase64Subscription(text);
      if (lines) {
        sawBase64 = true;
        for (const line of lines) names.add(nodeNameFromUri(line));
      }
    }
  }
  const allNames = [...names];
  const realNodeCount = allNames.filter((name) => !parseInfoNode(name)).length;
  return { sawClash, sawBase64, realNodeCount, info: collectUpstreamInfo(allNames) };
}

/**
 * Paste-and-deliver: the admin pastes the upstream subscription URL bought
 * for this order; the system validates it, creates the entitlement, writes
 * the branded /sub/:token link as the order delivery content and notifies
 * the buyer through the existing DELIVERY_SUCCESS event.
 */
async function internalOnDeliverSubscription(input: DeliverSubscriptionInput) {
  const { database, runtime, db } = requireAdmin();
  const upstreamUrl = input?.upstreamUrl?.trim() ?? "";
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(upstreamUrl);
    if (parsedUrl.protocol !== "https:") throw new Error("not https");
  } catch {
    appError("SUBSCRIPTION_UPSTREAM_URL_INVALID");
  }
  const [record] = await db.select().from(order).where(eq(order.id, input.orderId)).limit(1);
  if (!record) appError("ORDER_NOT_FOUND");
  if (record.paymentStatus !== "PAID") appError("ORDER_NOT_PAID");
  if (record.fulfillmentSourceSnapshot !== "LOCAL" || record.deliveryTypeSnapshot !== "MANUAL") {
    appError("ORDER_DELIVERY_TYPE_INVALID");
  }
  if (record.deliveryStatus === "DELIVERED") appError("ORDER_ALREADY_DELIVERED");

  const upstreamUrlHash = await sha256Hex(parsedUrl.toString());
  const [duplicate] = await db
    .select({ id: subscriptionEntitlement.id })
    .from(subscriptionEntitlement)
    .where(eq(subscriptionEntitlement.upstreamUrlHash, upstreamUrlHash))
    .limit(1);
  const probe = await probeUpstream(parsedUrl.toString());
  if (!probe.realNodeCount) appError("SUBSCRIPTION_UPSTREAM_UNREACHABLE");

  const durationDays = input.durationDays ?? null;
  const trafficQuotaBytes = input.trafficQuotaGB ? Math.round(input.trafficQuotaGB * 1024 ** 3) : null;
  const warnings: string[] = [];
  if (duplicate) warnings.push("UPSTREAM_ALREADY_DELIVERED");
  if (durationDays && probe.info.expiresAt) {
    const upstreamDays = (probe.info.expiresAt.getTime() - Date.now()) / 86_400_000;
    if (upstreamDays < durationDays - 1) warnings.push("UPSTREAM_EXPIRES_BEFORE_PLAN");
  }
  if (trafficQuotaBytes && probe.info.remainingBytes != null && probe.info.remainingBytes < trafficQuotaBytes * 0.9) {
    warnings.push("UPSTREAM_TRAFFIC_BELOW_PLAN");
  }
  if (warnings.length && !input.force) {
    return { delivered: false as const, warnings, nodeCount: probe.realNodeCount, info: probe.info };
  }

  const secret = typeof runtime.BETTER_AUTH_SECRET === "string" ? runtime.BETTER_AUTH_SECRET : "";
  if (!secret) appError("SUBSCRIPTION_SECRET_UNAVAILABLE");
  const site = await getSiteSettings(database);
  const siteOrigin = site.siteUrl?.replace(/\/$/, "") ?? "";
  if (!siteOrigin) appError("SITE_URL_NOT_CONFIGURED");

  const token = generateSubscriptionToken();
  const now = new Date();
  const [entitlement] = await db.insert(subscriptionEntitlement).values({
    tokenHash: await sha256Hex(token),
    orderId: record.id,
    ownerUserId: record.ownerUserId,
    productSkuId: record.productSkuId,
    planNameSnapshot: record.productSkuNameSnapshot ?? record.productNameSnapshot ?? "",
    durationDays,
    trafficQuotaBytes,
    trafficReset: input.trafficReset ?? (durationDays ? "MONTHLY" : "NONE"),
    upstreamUrlCipher: await encryptUpstreamUrl(parsedUrl.toString(), secret),
    upstreamUrlHash: duplicate ? `${upstreamUrlHash}#${record.id}` : upstreamUrlHash,
    status: "ACTIVE",
    startsAt: now,
    expiresAt: durationDays ? new Date(now.getTime() + durationDays * 86_400_000) : null,
    upstreamRemainingBytes: probe.info.remainingBytes,
    upstreamResetDays: probe.info.resetInDays,
    upstreamExpiresAt: probe.info.expiresAt,
    upstreamInfoUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
  }).returning({ id: subscriptionEntitlement.id });

  const subscriptionLink = `${siteOrigin}/sub/${token}`;
  const deliveryContent = [
    `365shop 订阅链接：${subscriptionLink}`,
    "导入方法：复制链接，在客户端（Clash / Stash / v2rayN / Shadowrocket 等）中选择「从 URL 导入订阅」粘贴即可。节点失效时刷新订阅即可恢复，链接不变。",
    durationDays ? `有效期：自开通起 ${durationDays} 天，到期前本站会邮件提醒续费。` : "流量包：不限时间，用完为止，可回本站加量。",
  ].join("\n");

  const deliveryToken = crypto.randomUUID();
  const nowMs = Date.now();
  const claimed = await database.prepare(
    "UPDATE `order` SET deliveryStatus = 'DELIVERING', deliveryToken = ?, deliveryLeaseUntil = ?, updatedAt = ? WHERE id = ? AND paymentStatus = 'PAID' AND fulfillmentSourceSnapshot = 'LOCAL' AND deliveryTypeSnapshot = 'MANUAL' AND (deliveryStatus IN ('NOT_DELIVERED', 'FAILED') OR (deliveryStatus = 'DELIVERING' AND deliveryLeaseUntil < ?))",
  ).bind(deliveryToken, nowMs + 5 * 60 * 1000, nowMs, record.id, nowMs).run();
  if (claimed.meta.changes !== 1) {
    await db.delete(subscriptionEntitlement).where(eq(subscriptionEntitlement.id, entitlement.id));
    appError("ORDER_DELIVERY_IN_PROGRESS");
  }
  try {
    await database.batch([
      database.prepare(
        "INSERT INTO orderDelivery (orderId, deliveryType, attemptToken, contentSnapshot, errorCode, status, createdAt) VALUES (?, 'MANUAL', ?, ?, NULL, 'SUCCESS', ?)",
      ).bind(record.id, deliveryToken, JSON.stringify([deliveryContent]), nowMs),
      database.prepare(
        "UPDATE `order` SET status = 'DELIVERED', deliveryStatus = 'DELIVERED', deliveryToken = NULL, deliveryLeaseUntil = NULL, deliveredAt = ?, updatedAt = ? WHERE id = ? AND deliveryStatus = 'DELIVERING' AND deliveryToken = ?",
      ).bind(nowMs, nowMs, record.id, deliveryToken),
      database.prepare(
        "INSERT INTO transactionGuard (id, value) VALUES (1, changes()) ON CONFLICT(id) DO UPDATE SET value = excluded.value",
      ),
      database.prepare(
        "INSERT INTO orderEvent (eventKey, orderId, scene, status, attemptCount, availableAt, createdAt, updatedAt) VALUES (?, ?, 'DELIVERY_SUCCESS', 'PENDING', 0, ?, ?, ?)",
      ).bind(`subscription-delivery:${deliveryToken}`, record.id, nowMs, nowMs, nowMs),
    ]);
  } catch {
    await db.delete(subscriptionEntitlement).where(eq(subscriptionEntitlement.id, entitlement.id));
    appError("ORDER_DELIVERY_IN_PROGRESS");
  }
  await notifyOrderEmailEvents(database, runtime);
  return {
    delivered: true as const,
    warnings,
    entitlementId: entitlement.id,
    subscriptionLink,
    nodeCount: probe.realNodeCount,
  };
}

export const onDeliverSubscription = telefuncAction(internalOnDeliverSubscription);

async function internalOnListAdminSubscriptions() {
  const { db } = requireAdmin();
  const records = await db.select({
    id: subscriptionEntitlement.id,
    orderId: subscriptionEntitlement.orderId,
    ownerUserId: subscriptionEntitlement.ownerUserId,
    planName: subscriptionEntitlement.planNameSnapshot,
    status: subscriptionEntitlement.status,
    startsAt: subscriptionEntitlement.startsAt,
    expiresAt: subscriptionEntitlement.expiresAt,
    trafficQuotaBytes: subscriptionEntitlement.trafficQuotaBytes,
    upstreamRemainingBytes: subscriptionEntitlement.upstreamRemainingBytes,
    upstreamExpiresAt: subscriptionEntitlement.upstreamExpiresAt,
    lastFetchStatus: subscriptionEntitlement.lastFetchStatus,
  }).from(subscriptionEntitlement).orderBy(desc(subscriptionEntitlement.id)).limit(200);
  return { subscriptions: records };
}

export interface RenewSubscriptionInput {
  entitlementId: number;
  /** New upstream URL bought for the renewal; omit when upstream was extended in place. */
  upstreamUrl?: string;
  addDays?: number | null;
  trafficQuotaGB?: number | null;
}

/** Renewal keeps the buyer token/link: swap or extend upstream behind it. */
async function internalOnRenewSubscription(input: RenewSubscriptionInput) {
  const { db, runtime } = requireAdmin();
  const [record] = await db.select().from(subscriptionEntitlement)
    .where(eq(subscriptionEntitlement.id, input.entitlementId)).limit(1);
  if (!record) appError("SUBSCRIPTION_NOT_FOUND");
  const now = new Date();
  const updates: Record<string, unknown> = { status: "ACTIVE", updatedAt: now };
  if (input.addDays && input.addDays > 0) {
    const base = record.expiresAt && record.expiresAt > now ? record.expiresAt : now;
    updates.expiresAt = new Date(base.getTime() + input.addDays * 86_400_000);
    updates.durationDays = (record.durationDays ?? 0) + input.addDays;
  }
  if (input.trafficQuotaGB && input.trafficQuotaGB > 0) {
    updates.trafficQuotaBytes = Math.round(input.trafficQuotaGB * 1024 ** 3);
  }
  const upstreamUrl = input.upstreamUrl?.trim() ?? "";
  if (upstreamUrl) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(upstreamUrl);
      if (parsedUrl.protocol !== "https:") throw new Error("not https");
    } catch {
      appError("SUBSCRIPTION_UPSTREAM_URL_INVALID");
    }
    const upstreamUrlHash = await sha256Hex(parsedUrl!.toString());
    const [duplicate] = await db.select({ id: subscriptionEntitlement.id }).from(subscriptionEntitlement)
      .where(eq(subscriptionEntitlement.upstreamUrlHash, upstreamUrlHash)).limit(1);
    if (duplicate && duplicate.id !== record.id) appError("SUBSCRIPTION_UPSTREAM_ALREADY_DELIVERED");
    const probe = await probeUpstream(parsedUrl!.toString());
    if (!probe.realNodeCount) appError("SUBSCRIPTION_UPSTREAM_UNREACHABLE");
    const secret = typeof runtime.BETTER_AUTH_SECRET === "string" ? runtime.BETTER_AUTH_SECRET : "";
    if (!secret) appError("SUBSCRIPTION_SECRET_UNAVAILABLE");
    updates.upstreamUrlCipher = await encryptUpstreamUrl(parsedUrl!.toString(), secret);
    updates.upstreamUrlHash = upstreamUrlHash;
    updates.upstreamRemainingBytes = probe.info.remainingBytes;
    updates.upstreamResetDays = probe.info.resetInDays;
    updates.upstreamExpiresAt = probe.info.expiresAt;
    updates.upstreamInfoUpdatedAt = now;
  }
  await db.update(subscriptionEntitlement).set(updates)
    .where(eq(subscriptionEntitlement.id, record.id));
  return { renewed: true as const, entitlementId: record.id, expiresAt: (updates.expiresAt as Date | undefined) ?? record.expiresAt };
}

export const onListAdminSubscriptions = telefuncAction(internalOnListAdminSubscriptions);
export const onRenewSubscription = telefuncAction(internalOnRenewSubscription);

/** Re-send the delivery email (link + QR) for an existing entitlement. */
async function internalOnResendSubscriptionEmail(input: { entitlementId: number }) {
  const { database, runtime, db } = requireAdmin();
  const [record] = await db.select().from(subscriptionEntitlement)
    .where(eq(subscriptionEntitlement.id, input.entitlementId)).limit(1);
  if (!record) appError("SUBSCRIPTION_NOT_FOUND");
  const nowMs = Date.now();
  await database.prepare(
    "INSERT INTO orderEvent (eventKey, orderId, scene, status, attemptCount, availableAt, createdAt, updatedAt) VALUES (?, ?, 'DELIVERY_SUCCESS', 'PENDING', 0, ?, ?, ?)",
  ).bind(`subscription-resend:${record.id}:${nowMs}`, record.orderId, nowMs, nowMs, nowMs).run();
  await notifyOrderEmailEvents(database, runtime);
  return { resent: true as const };
}
export const onResendSubscriptionEmail = telefuncAction(internalOnResendSubscriptionEmail);
