import { eq } from "drizzle-orm";
import type { AppDb } from "@/database/drizzle";
import { subscriptionEntitlement, subscriptionNodeName } from "@/database/drizzle/schema";
import { decryptUpstreamUrl, sha256Hex } from "./crypto";
import {
  clashProxyNames,
  collectUpstreamInfo,
  decodeBase64Subscription,
  identifyNode,
  isClashYaml,
  nodeNameFromUri,
  parseInfoNode,
  rewriteBase64Subscription,
  rewriteClashYaml,
  suggestDisplayNames,
  type UpstreamInfo,
} from "./rewrite";

export type Entitlement = typeof subscriptionEntitlement.$inferSelect;

export interface SubscriptionPayload {
  body: string;
  contentType: string;
  info: UpstreamInfo;
  entitlement: Entitlement;
}

export class SubscriptionError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

async function loadEntitlement(db: AppDb, token: string): Promise<Entitlement> {
  const tokenHash = await sha256Hex(token);
  const [record] = await db
    .select()
    .from(subscriptionEntitlement)
    .where(eq(subscriptionEntitlement.tokenHash, tokenHash))
    .limit(1);
  if (!record) throw new SubscriptionError("SUBSCRIPTION_NOT_FOUND", 404);
  if (record.status === "SUSPENDED") throw new SubscriptionError("SUBSCRIPTION_SUSPENDED", 403);
  if (record.status === "EXPIRED" || (record.expiresAt && record.expiresAt.getTime() <= Date.now())) {
    throw new SubscriptionError("SUBSCRIPTION_EXPIRED", 403);
  }
  if (record.status !== "ACTIVE") throw new SubscriptionError("SUBSCRIPTION_NOT_ACTIVE", 403);
  return record;
}

/**
 * Resolve display names for the current upstream node list against the
 * persisted mapping. Existing mappings win (exact name first, then the
 * region|protocol|ordinal fallback), so a refresh after upstream parameter
 * changes keeps the names the buyer already sees. New nodes get fresh
 * numbers and are persisted.
 */
async function buildRenameMap(
  db: AppDb,
  entitlementId: number,
  upstreamNames: string[],
): Promise<Map<string, string>> {
  const realNames = upstreamNames.filter((name) => !parseInfoNode(name));
  const existing = await db
    .select()
    .from(subscriptionNodeName)
    .where(eq(subscriptionNodeName.entitlementId, entitlementId));
  const byMatchKey = new Map(existing.map((row) => [row.matchKey, row]));
  const byFallbackKey = new Map(existing.map((row) => [row.fallbackKey, row]));
  const suggested = suggestDisplayNames(realNames);
  const usedDisplayNames = new Set(existing.map((row) => row.displayName));
  const result = new Map<string, string>();
  const groupOrdinals = new Map<string, number>();
  const now = new Date();

  for (const name of realNames) {
    const probe = identifyNode(name, 0);
    const groupKey = `${probe.regionLabel}|${probe.protocol ?? ""}`;
    const ordinal = (groupOrdinals.get(groupKey) ?? 0) + 1;
    groupOrdinals.set(groupKey, ordinal);
    const identity = identifyNode(name, ordinal);

    const hit = byMatchKey.get(identity.matchKey) ?? byFallbackKey.get(identity.fallbackKey);
    if (hit) {
      result.set(name, hit.displayName);
      continue;
    }
    let displayName = suggested.get(name) ?? `${identity.flag} ${identity.regionLabel}`;
    if (usedDisplayNames.has(displayName)) {
      let counter = 2;
      while (usedDisplayNames.has(`${displayName} ${counter}`)) counter += 1;
      displayName = `${displayName} ${counter}`;
    }
    usedDisplayNames.add(displayName);
    result.set(name, displayName);
    await db.insert(subscriptionNodeName).values({
      entitlementId,
      matchKey: identity.matchKey,
      fallbackKey: identity.fallbackKey,
      displayName,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoNothing();
  }
  return result;
}

/** Old Clash clients get rejected/unsupported payloads upstream; ask as ClashMeta. */
export function normalizeUpstreamUserAgent(userAgent: string): string {
  const ua = userAgent.trim();
  if (!ua) return "ClashMeta/1.18.0";
  if (/clash/i.test(ua) && !/meta|mihomo|verge|flclash|stash/i.test(ua)) return "ClashMeta/1.18.0";
  return ua;
}

export async function fetchSubscriptionPayload(
  db: AppDb,
  env: Record<string, unknown>,
  token: string,
  userAgent: string,
): Promise<SubscriptionPayload> {
  const entitlement = await loadEntitlement(db, token);
  const secret = typeof env.BETTER_AUTH_SECRET === "string" ? env.BETTER_AUTH_SECRET : "";
  if (!secret) throw new SubscriptionError("SUBSCRIPTION_SECRET_UNAVAILABLE", 500);
  const upstreamUrl = await decryptUpstreamUrl(entitlement.upstreamUrlCipher, secret);

  let upstreamText: string;
  try {
    const response = await fetch(upstreamUrl, {
      headers: { "User-Agent": normalizeUpstreamUserAgent(userAgent) },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`UPSTREAM_HTTP_${response.status}`);
    upstreamText = await response.text();
  } catch (error) {
    await db.update(subscriptionEntitlement)
      .set({ lastFetchStatus: "FAILED", lastFetchError: error instanceof Error ? error.message : "UPSTREAM_FETCH_FAILED", updatedAt: new Date() })
      .where(eq(subscriptionEntitlement.id, entitlement.id));
    throw new SubscriptionError("SUBSCRIPTION_UPSTREAM_UNAVAILABLE", 502);
  }

  const clash = isClashYaml(upstreamText);
  const base64Lines = clash ? null : decodeBase64Subscription(upstreamText);
  if (!clash && !base64Lines) throw new SubscriptionError("SUBSCRIPTION_UPSTREAM_FORMAT_UNSUPPORTED", 502);

  const upstreamNames = clash ? clashProxyNames(upstreamText) : (base64Lines ?? []).map(nodeNameFromUri);
  const info = collectUpstreamInfo(upstreamNames);
  const renameMap = await buildRenameMap(db, entitlement.id, upstreamNames);
  const rename = (name: string) => renameMap.get(name) ?? null;

  const body = clash
    ? rewriteClashYaml(upstreamText, rename)
    : rewriteBase64Subscription(base64Lines ?? [], rename);

  await db.update(subscriptionEntitlement)
    .set({
      upstreamRemainingBytes: info.remainingBytes,
      upstreamResetDays: info.resetInDays,
      upstreamExpiresAt: info.expiresAt,
      upstreamInfoUpdatedAt: new Date(),
      lastFetchStatus: "SUCCESS",
      lastFetchError: null,
      updatedAt: new Date(),
    })
    .where(eq(subscriptionEntitlement.id, entitlement.id));

  return {
    body,
    contentType: clash ? "text/yaml; charset=utf-8" : "text/plain; charset=utf-8",
    info,
    entitlement,
  };
}

/** Standard subscription-userinfo header value, in the shop's plan terms. */
export function subscriptionUserinfoHeader(payload: SubscriptionPayload): string | null {
  const { entitlement, info } = payload;
  const parts: string[] = [];
  const remaining = info.remainingBytes ?? entitlement.upstreamRemainingBytes;
  if (remaining != null) {
    // Fall back to remaining-as-total when the plan quota was not recorded,
    // so clients still show traffic instead of nothing.
    const total = entitlement.trafficQuotaBytes ?? remaining;
    const used = Math.max(0, total - remaining);
    parts.push(`upload=0`, `download=${used}`, `total=${total}`);
  }
  const expiresAt = entitlement.expiresAt ?? info.expiresAt;
  if (expiresAt) parts.push(`expire=${Math.floor(expiresAt.getTime() / 1000)}`);
  return parts.length ? parts.join("; ") : null;
}
