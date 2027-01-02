import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { createDrizzleDb } from "@/database/drizzle";
import { order, pageView, siteSetting, subscriptionEntitlement } from "@/database/drizzle/schema";

export async function sendTelegram(token: string, chatId: string, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`TELEGRAM_SEND_FAILED_${res.status}`);
}

/** Shanghai (UTC+8) calendar day string for a Date. */
export function shanghaiDay(date: Date) {
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

async function loadSettings(database: D1Database) {
  const db = createDrizzleDb(database);
  const [record] = await db.select().from(siteSetting).where(eq(siteSetting.id, 1)).limit(1);
  return { db, record };
}

/** Daily report: yesterday (Shanghai) visits, sources, regions, orders. */
export async function sendDailyReport(database: D1Database, now = new Date()) {
  const { db, record } = await loadSettings(database);
  if (!record?.tgReportBotToken || !record.tgChatId) return { sent: false as const };
  const yesterday = shanghaiDay(new Date(now.getTime() - 86_400_000));
  const dayStartUtc = new Date(`${yesterday}T00:00:00+08:00`);
  const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);

  const [total] = await db.select({ count: sql<number>`count(*)` }).from(pageView).where(eq(pageView.day, yesterday));
  const sources = await db.select({ host: pageView.refererHost, count: sql<number>`count(*)` })
    .from(pageView).where(eq(pageView.day, yesterday))
    .groupBy(pageView.refererHost).orderBy(desc(sql`count(*)`)).limit(5);
  const regions = await db.select({ country: pageView.country, count: sql<number>`count(*)` })
    .from(pageView).where(eq(pageView.day, yesterday))
    .groupBy(pageView.country).orderBy(desc(sql`count(*)`)).limit(5);
  const orders = await db.select({ paymentStatus: order.paymentStatus, amount: order.amount, currency: order.currency })
    .from(order).where(and(gte(order.createdAt, dayStartUtc), lt(order.createdAt, dayEndUtc)));
  const paid = orders.filter((o) => o.paymentStatus === "PAID");
  const paidUsd = paid.filter((o) => o.currency === "USD").reduce((sum, o) => sum + o.amount, 0) / 100;

  const lines = [
    `📊 365shop 日报 ${yesterday}`,
    `真实访问：${total?.count ?? 0} 次`,
    `来源 Top5：${sources.length ? sources.map((s) => `${s.host || "直接访问"} ${s.count}`).join("、") : "无"}`,
    `地区 Top5：${regions.length ? regions.map((r) => `${r.country || "未知"} ${r.count}`).join("、") : "无"}`,
    `昨日订单：${orders.length} 笔，已付 ${paid.length} 笔，金额 $${paidUsd.toFixed(2)}`,
  ];
  await sendTelegram(record.tgReportBotToken, record.tgChatId, lines.join("\n"));
  return { sent: true as const };
}

/** Expiry reminder: ACTIVE entitlements expiring within 3 days. */
export async function sendExpiryReminder(database: D1Database, now = new Date()) {
  const { db, record } = await loadSettings(database);
  if (!record?.tgExpireBotToken || !record.tgChatId) return { sent: false as const, count: 0 };
  const rows = await db.select({
    planName: subscriptionEntitlement.planNameSnapshot,
    expiresAt: subscriptionEntitlement.expiresAt,
    contactValue: order.contactValue,
    orderNo: order.orderNo,
  }).from(subscriptionEntitlement)
    .leftJoin(order, eq(subscriptionEntitlement.orderId, order.id))
    .where(and(
      eq(subscriptionEntitlement.status, "ACTIVE"),
      gte(subscriptionEntitlement.expiresAt, now),
      lt(subscriptionEntitlement.expiresAt, new Date(now.getTime() + 3 * 86_400_000)),
    ))
    .orderBy(subscriptionEntitlement.expiresAt);
  if (!rows.length) return { sent: false as const, count: 0 };
  const lines = [
    `⏰ 订阅到期提醒（未来 3 天内 ${rows.length} 条）`,
    ...rows.map((r) => `· ${r.contactValue || "未知邮箱"}｜${r.planName || "订阅"}｜到期 ${r.expiresAt ? shanghaiDay(r.expiresAt) : "-"}｜订单 ${r.orderNo || "-"}`),
    "请发邮件唤起客户续费。",
  ];
  await sendTelegram(record.tgExpireBotToken, record.tgChatId, lines.join("\n"));
  return { sent: true as const, count: rows.length };
}
