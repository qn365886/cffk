<template>
  <section id="plans" class="mx-auto w-full max-w-6xl px-5 pb-4 pt-10 sm:pt-12">
    <div class="mb-6">
      <h2 class="text-xl font-semibold tracking-normal">订阅套餐</h2>
      <p class="mt-1 text-sm text-muted-foreground">多地区优质节点，干净流畅，支持解锁 ChatGPT、Gemini、Muse 等 AI 工具。</p>
    </div>
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <article v-for="(plan, planIndex) in subscriptionPlans" :key="plan.slug" class="flex flex-col rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-lg">
        <div class="flex items-start justify-between gap-2">
          <h3 class="min-h-12 font-semibold leading-snug">{{ plan.name }}</h3>
          <Badge v-if="plan.badge" variant="secondary" class="shrink-0">{{ plan.badge }}</Badge>
          <Badge v-else variant="outline" class="shrink-0 text-emerald-600">库存充足</Badge>
        </div>
        <div class="mt-5 text-center">
          <span class="align-top text-lg font-medium">US$</span>
          <span class="text-5xl font-bold tracking-tight">{{ plan.periods[selected[planIndex]].price.toFixed(2) }}</span>
          <span class="text-sm text-muted-foreground">{{ plan.periods[selected[planIndex]].suffix }}</span>
        </div>
        <div class="mt-5 grid min-h-10 gap-1.5" :style="{ gridTemplateColumns: `repeat(${plan.periods.length}, minmax(0, 1fr))` }">
          <a v-for="(period, periodIndex) in plan.periods" :key="period.label" :href="`/?p_${plan.slug}=${encodeURIComponent(period.label)}#plans`" class="cursor-pointer rounded-md border px-1 py-1.5 text-center text-sm font-medium transition-colors" :class="selected[planIndex] === periodIndex ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'" @click.prevent="selected[planIndex] = periodIndex" @mouseenter="selected[planIndex] = periodIndex" @focus="selected[planIndex] = periodIndex">{{ period.label }}</a>
        </div>
        <ul class="mt-5 flex-1 space-y-2 text-sm leading-6 text-muted-foreground">
          <li>{{ plan.trafficLine }}</li>
          <li>节点干净，流畅稳定</li>
          <li>支持解锁 ChatGPT / Gemini / Muse 等 AI 工具</li>
          <li>同时在线 {{ plan.devices }} 台设备</li>
          <li>多地区节点，失效刷新订阅即可恢复</li>
          <li>支持 Clash / v2rayN / Shadowrocket 等主流客户端</li>
          <li>虚拟商品，开通后不支持无理由退款</li>
        </ul>
        <Button class="mt-6 w-full cursor-pointer" as-child><a :href="`/product/${plan.slug}?direct=1&sku=${encodeURIComponent(plan.periods[selected[planIndex]].label)}`">立即下单</a></Button>
      </article>
    </div>
    <p class="mt-4 text-sm text-muted-foreground">还没有客户端？<a class="font-medium text-foreground underline underline-offset-4" href="/download">前往客户端下载与导入教程</a></p>
  </section>
</template>

<script setup lang="ts">
import { reactive } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { subscriptionPlans } from "@/lib/subscription-plans";

const pageContext = usePageContext() as ReturnType<typeof usePageContext> & { urlParsed?: { search?: Record<string, string> } };
const search = pageContext.urlParsed?.search ?? {};
const selected = reactive(subscriptionPlans.map((plan) => {
  const wanted = search[`p_${plan.slug}`];
  const index = wanted ? plan.periods.findIndex((period) => period.label === wanted) : -1;
  return index >= 0 ? index : 0;
}));
</script>
