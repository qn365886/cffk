<template>
  <main class="min-h-screen bg-muted/30">
    <header class="fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <StorefrontBrand />
        <PublicNav />
      </div>
    </header>
    <section class="mx-auto max-w-6xl px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
      <div class="mb-6">
        <h1 class="text-2xl font-semibold">我的订阅</h1>
        <p class="mt-1 text-sm text-muted-foreground">订阅链接在订单详情中查看。续费请回本站下单，链接不变，刷新订阅即可。</p>
      </div>
      <div v-if="loading" class="text-sm text-muted-foreground">加载中...</div>
      <div v-else-if="!subscriptions.length" class="rounded-md border bg-background p-6 text-sm text-muted-foreground">暂无订阅。购买订阅套餐并开通后会显示在这里。</div>
      <div v-else class="grid gap-4 sm:grid-cols-2">
        <Card v-for="item in subscriptions" :key="item.id">
          <CardHeader>
            <div class="flex items-center justify-between gap-3">
              <CardTitle class="text-base">{{ item.planName || "订阅套餐" }}</CardTitle>
              <Badge :variant="item.status === 'ACTIVE' ? 'default' : 'secondary'">{{ statusLabel(item.status) }}</Badge>
            </div>
            <CardDescription>开通于 {{ formatDate(item.startsAt) }}</CardDescription>
          </CardHeader>
          <CardContent class="grid gap-2 text-sm">
            <p v-if="item.expiresAt">到期时间：{{ formatDate(item.expiresAt) }}<span v-if="remainingDays(item) !== null" class="text-muted-foreground">（剩余 {{ remainingDays(item) }} 天）</span></p>
            <p v-else>流量包：不限时间</p>
            <p v-if="item.upstreamRemainingBytes !== null">剩余流量：{{ formatGB(item.upstreamRemainingBytes) }}<span v-if="item.trafficQuotaBytes" class="text-muted-foreground"> / {{ formatGB(item.trafficQuotaBytes) }}</span></p>
            <p v-if="item.upstreamResetDays !== null" class="text-muted-foreground">流量 {{ item.upstreamResetDays }} 天后重置</p>
            <Button class="mt-2 w-fit" size="sm" as-child><a href="/">回本站续费</a></Button>
          </CardContent>
        </Card>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import PublicNav from "@/components/storefront/PublicNav.vue";
import StorefrontBrand from "@/components/storefront/StorefrontBrand.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { runTelefunc } from "@/lib/telefunc-client";
import { onListMySubscriptions } from "@/server/subscription/public.telefunc";

type Subscription = Awaited<ReturnType<typeof onListMySubscriptions>>["subscriptions"][number];
const subscriptions = ref<Subscription[]>([]);
const loading = ref(true);
function statusLabel(status: Subscription["status"]) { return { PENDING: "开通中", ACTIVE: "生效中", EXPIRED: "已到期", SUSPENDED: "已停用" }[status]; }
function formatDate(value: Date | string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function formatGB(bytes: number) { return `${(bytes / 1024 ** 3).toFixed(1)} GB`; }
function remainingDays(item: Subscription) { if (!item.expiresAt) return null; return Math.max(0, Math.ceil((new Date(item.expiresAt).getTime() - Date.now()) / 86_400_000)); }
onMounted(async () => {
  try {
    const result = await runTelefunc(() => onListMySubscriptions(), { errorMessage: "读取订阅失败，请先登录。" });
    subscriptions.value = result.subscriptions;
  } catch { /* toast shown */ } finally { loading.value = false; }
});
</script>
