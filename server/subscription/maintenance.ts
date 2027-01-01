import { and, eq, lt } from "drizzle-orm";
import { createDrizzleDb } from "@/database/drizzle";
import { subscriptionEntitlement } from "@/database/drizzle/schema";

/** Auto-disable entitlements past their plan expiry (traffic packs have none). */
export async function expireSubscriptionEntitlements(database: D1Database, now = new Date()) {
  const db = createDrizzleDb(database);
  const updated = await db.update(subscriptionEntitlement)
    .set({ status: "EXPIRED", updatedAt: now })
    .where(and(eq(subscriptionEntitlement.status, "ACTIVE"), lt(subscriptionEntitlement.expiresAt, now)))
    .returning({ id: subscriptionEntitlement.id });
  return { expired: updated.length };
}

// Redeploy trigger: previous deploy hit CF script startup timeout (10021).
