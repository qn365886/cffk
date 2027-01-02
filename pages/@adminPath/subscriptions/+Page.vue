<template>
  <section class="flex w-full flex-col gap-6">
    <AdminPageHeader />
    <div class="flex items-center justify-between">
      <p class="text-sm text-muted-foreground">共 {{ subscriptions.length }} 条订阅权益。续费时粘贴新上游链接，买家链接不变。</p>
      <Button variant="outline" size="sm" :disabled="loading" @click="load">刷新</Button>
    </div>
    <div class="overflow-x-auto rounded-md border">
      <table class="w-full text-sm">
        <thead><tr class="border-b bg-muted/40 text-left"><th class="p-3">套餐</th><th class="p-3">订单</th><th class="p-3">状态</th><th class="p-3">到期</th><th class="p-3">剩余流量</th><th class="p-3">上游到期</th><th class="p-3 text-right">操作</th></tr></thead>
        <tbody>
          <tr v-for="item in subscriptions" :key="item.id" class="border-b last:border-0">
            <td class="p-3 font-medium">{{ item.planName || "-" }}</td>
            <td class="p-3">#{{ item.orderId }}</td>
            <td class="p-3"><Badge :variant="item.status === 'ACTIVE' ? 'default' : 'secondary'">{{ statusLabel(item.status) }}</Badge></td>
            <td class="p-3">{{ item.expiresAt ? formatDate(item.expiresAt) : "不限时" }}</td>
            <td class="p-3">{{ item.upstreamRemainingBytes !== null ? formatGB(item.upstreamRemainingBytes) : "-" }}</td>
            <td class="p-3">{{ item.upstreamExpiresAt ? formatDate(item.upstreamExpiresAt) : "-" }}</td>
            <td class="p-3 text-right"><Button variant="ghost" size="sm" @click="openRenew(item)">续费/换链</Button><Button variant="ghost" size="sm" @click="resend(item)">补发邮件</Button></td>
          </tr>
          <tr v-if="!subscriptions.length"><td colspan="7" class="p-6 text-center text-muted-foreground">暂无订阅权益</td></tr>
        </tbody>
      </table>
    </div>
    <Dialog v-model:open="renewOpen">
      <DialogContent class="max-w-xl">
        <DialogHeader><DialogTitle>续费 / 换上游链接</DialogTitle><DialogDescription>买家订阅链接不变。粘贴续费采购的新上游链接，或只延长天数（上游已原地延期时）。</DialogDescription></DialogHeader>
        <div class="grid gap-4 py-2">
          <label class="grid gap-2 text-sm font-medium">新上游订阅链接（可空）<Input v-model="form.upstreamUrl" placeholder="https://..." /></label>
          <div class="grid grid-cols-2 gap-3">
            <label class="grid gap-2 text-sm font-medium">延长天数<Input v-model="form.addDays" type="number" min="0" /></label>
            <label class="grid gap-2 text-sm font-medium">新流量额度 GB（可空）<Input v-model="form.trafficQuotaGB" type="number" min="0" /></label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" :disabled="busy" @click="renewOpen = false">取消</Button>
          <Button :disabled="busy" @click="submitRenew">{{ busy ? "处理中..." : "确认续费" }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>

<script lang="ts" setup>
import { onMounted, reactive, ref } from "vue";
import AdminPageHeader from "@/components/admin/AdminPageHeader.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "vue-sonner";
import { runTelefunc } from "@/lib/telefunc-client";
import { onListAdminSubscriptions, onRenewSubscription, onResendSubscriptionEmail } from "@/server/subscription/admin.telefunc";

type Subscription = Awaited<ReturnType<typeof onListAdminSubscriptions>>["subscriptions"][number];
const subscriptions = ref<Subscription[]>([]);
const loading = ref(false); const busy = ref(false); const renewOpen = ref(false);
const targetId = ref<number | null>(null);
const form = reactive({ upstreamUrl: "", addDays: "30", trafficQuotaGB: "" });
function statusLabel(status: Subscription["status"]) { return { PENDING: "开通中", ACTIVE: "生效中", EXPIRED: "已到期", SUSPENDED: "已停用" }[status]; }
function formatDate(value: Date | string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function formatGB(bytes: number) { return `${(bytes / 1024 ** 3).toFixed(1)} GB`; }
async function load() { loading.value = true; try { const result = await runTelefunc(() => onListAdminSubscriptions(), { errorMessage: "读取订阅失败。" }); subscriptions.value = result.subscriptions; } catch { /* toast shown */ } finally { loading.value = false; } }
function openRenew(item: Subscription) { targetId.value = item.id; form.upstreamUrl = ""; form.addDays = "30"; form.trafficQuotaGB = ""; renewOpen.value = true; }
async function resend(item: { id: number }) {
  await runTelefunc(() => onResendSubscriptionEmail({ entitlementId: item.id }), { successMessage: "已补发订阅链接与二维码到买家邮箱。", errorMessage: "补发失败，请稍后重试。" });
}
async function submitRenew() {
  if (!targetId.value || busy.value) return;
  busy.value = true;
  try {
    await runTelefunc(() => onRenewSubscription({ entitlementId: targetId.value!, upstreamUrl: form.upstreamUrl.trim() || undefined, addDays: Number(form.addDays) > 0 ? Number(form.addDays) : null, trafficQuotaGB: Number(form.trafficQuotaGB) > 0 ? Number(form.trafficQuotaGB) : null }), { successMessage: "续费完成，买家链接不变。", errorMessage: "续费失败，请检查上游链接。" });
    renewOpen.value = false;
    await load();
  } catch { /* toast shown */ } finally { busy.value = false; }
}
onMounted(load);
</script>
