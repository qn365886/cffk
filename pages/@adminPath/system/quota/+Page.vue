<template>
  <section class="flex w-full flex-col gap-6">
    <AdminPageHeader />
    <div class="flex items-center justify-between">
      <p class="text-sm text-muted-foreground">Cloudflare 免费额度今日用量。额度按整个账户计算、所有站点共用，每天北京时间早上 8 点重置；用到 80% 标黄、95% 标红，接近上限时考虑升级 $5/月付费版。</p>
      <Button variant="outline" size="sm" :disabled="loading" @click="load">刷新</Button>
    </div>

    <div v-if="loading" class="rounded-md border p-6 text-sm text-muted-foreground">正在查询 Cloudflare 用量…</div>

    <div v-else-if="quota && !quota.configured" class="rounded-md border p-6 text-sm leading-7">
      <p class="font-medium">尚未配置 Cloudflare 查询凭据。</p>
      <p class="text-muted-foreground">
        请到<a class="text-primary underline" :href="settingsPath">站点配置 → 统计与额度</a>填写 Cloudflare 账户 ID 与只读 API 令牌（创建令牌时只给 Account → Account Analytics → Read 权限），保存后回本页刷新即可看到用量。
      </p>
    </div>

    <template v-else-if="quota && quota.configured">
      <div class="grid gap-4 md:grid-cols-3">
        <div class="rounded-md border p-4">
          <p class="text-sm font-medium">Workers 请求（账户总计）</p>
          <template v-if="quota.workers">
            <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatNumber(quota.workers.total) }} <span class="text-sm font-normal text-muted-foreground">/ {{ formatNumber(quota.workers.limit) }} 次</span></p>
            <div class="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full" :class="barClass(quota.workers.percent)" :style="{ width: `${Math.min(100, quota.workers.percent)}%` }"></div>
            </div>
            <p class="mt-2 text-xs text-muted-foreground">已用 {{ quota.workers.percent }}%，剩余 {{ formatNumber(Math.max(0, quota.workers.limit - quota.workers.total)) }} 次</p>
          </template>
          <p v-else class="mt-2 text-sm text-destructive">查询失败：{{ quota.workersError }}</p>
        </div>

        <div class="rounded-md border p-4">
          <p class="text-sm font-medium">D1 读取行数</p>
          <template v-if="quota.d1">
            <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatNumber(quota.d1.rowsRead) }} <span class="text-sm font-normal text-muted-foreground">/ {{ formatNumber(quota.d1.rowsReadLimit) }} 行</span></p>
            <div class="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full" :class="barClass(quota.d1.rowsReadPercent)" :style="{ width: `${Math.min(100, quota.d1.rowsReadPercent)}%` }"></div>
            </div>
            <p class="mt-2 text-xs text-muted-foreground">已用 {{ quota.d1.rowsReadPercent }}%（读查询 {{ formatNumber(quota.d1.readQueries) }} 次）</p>
          </template>
          <p v-else class="mt-2 text-sm text-destructive">查询失败：{{ quota.d1Error }}</p>
        </div>

        <div class="rounded-md border p-4">
          <p class="text-sm font-medium">D1 写入行数</p>
          <template v-if="quota.d1">
            <p class="mt-2 text-2xl font-semibold tabular-nums">{{ formatNumber(quota.d1.rowsWritten) }} <span class="text-sm font-normal text-muted-foreground">/ {{ formatNumber(quota.d1.rowsWrittenLimit) }} 行</span></p>
            <div class="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full" :class="barClass(quota.d1.rowsWrittenPercent)" :style="{ width: `${Math.min(100, quota.d1.rowsWrittenPercent)}%` }"></div>
            </div>
            <p class="mt-2 text-xs text-muted-foreground">已用 {{ quota.d1.rowsWrittenPercent }}%（写查询 {{ formatNumber(quota.d1.writeQueries) }} 次）</p>
          </template>
          <p v-else class="mt-2 text-sm text-destructive">查询失败：{{ quota.d1Error }}</p>
        </div>
      </div>

      <div v-if="quota.workers" class="overflow-x-auto rounded-md border">
        <table class="w-full text-sm">
          <thead><tr class="border-b bg-muted/40 text-left"><th class="p-3">Worker 脚本</th><th class="p-3">今日请求</th><th class="p-3">占免费额度</th></tr></thead>
          <tbody>
            <tr v-for="script in quota.workers.scripts" :key="script.name" class="border-b last:border-0">
              <td class="p-3 font-medium">{{ script.label }}</td>
              <td class="p-3 tabular-nums">{{ formatNumber(script.requests) }}</td>
              <td class="p-3 tabular-nums">{{ script.percentOfLimit }}%</td>
            </tr>
            <tr v-if="!quota.workers.scripts.length"><td colspan="3" class="p-6 text-center text-muted-foreground">今日暂无请求记录（统计有几分钟延迟）</td></tr>
          </tbody>
        </table>
      </div>

      <p class="text-xs text-muted-foreground">{{ quota.resetNote }}统计日期（UTC）：{{ quota.dateUtc }}。Cloudflare 统计有数分钟延迟，数字仅供参考。</p>
    </template>
  </section>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from "vue";
import AdminPageHeader from "@/components/admin/AdminPageHeader.vue";
import { Button } from "@/components/ui/button";
import { runTelefunc } from "@/lib/telefunc-client";
import { onGetCfQuota } from "@/server/site/quota.telefunc";
import { usePageContext } from "vike-vue/usePageContext";

type Quota = Awaited<ReturnType<typeof onGetCfQuota>>;
const quota = ref<Quota | null>(null);
const loading = ref(false);
const pageContext = usePageContext();
const settingsPath = computed(() => `/${pageContext.routeParams.adminPath}/system/settings`);

function formatNumber(value: number) {
  return value.toLocaleString("zh-CN");
}
function barClass(percent: number) {
  if (percent >= 95) return "bg-red-500";
  if (percent >= 80) return "bg-amber-500";
  return "bg-emerald-500";
}
async function load() {
  loading.value = true;
  try {
    quota.value = await runTelefunc(() => onGetCfQuota(), { errorMessage: "读取额度用量失败。" });
  } catch {
    /* toast shown */
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>
