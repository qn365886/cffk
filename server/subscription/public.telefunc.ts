import { desc, eq } from "drizzle-orm";
import { subscriptionEntitlement } from "@/database/drizzle/schema";
import { telefuncAction } from "@/server/telefunc-action";
import { requireUser } from "@/server/telefunc-context";

async function internalOnListMySubscriptions() {
  const { db, user } = requireUser();
  const records = await db.select({
    id: subscriptionEntitlement.id,
    planName: subscriptionEntitlement.planNameSnapshot,
    status: subscriptionEntitlement.status,
    startsAt: subscriptionEntitlement.startsAt,
    expiresAt: subscriptionEntitlement.expiresAt,
    trafficQuotaBytes: subscriptionEntitlement.trafficQuotaBytes,
    trafficReset: subscriptionEntitlement.trafficReset,
    upstreamRemainingBytes: subscriptionEntitlement.upstreamRemainingBytes,
    upstreamResetDays: subscriptionEntitlement.upstreamResetDays,
    upstreamInfoUpdatedAt: subscriptionEntitlement.upstreamInfoUpdatedAt,
  }).from(subscriptionEntitlement)
    .where(eq(subscriptionEntitlement.ownerUserId, user.id))
    .orderBy(desc(subscriptionEntitlement.id))
    .limit(50);
  return { subscriptions: records };
}

export const onListMySubscriptions = telefuncAction(internalOnListMySubscriptions);
