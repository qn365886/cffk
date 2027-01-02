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
        <h1 class="text-2xl font-semibold">客户端下载</h1>
        <p class="mt-1 text-sm text-muted-foreground">选择你的设备下载客户端，再把本站订阅链接导入即可使用。下载链接均指向各客户端官方发布页。</p>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <Card v-for="group in groups" :key="group.platform">
          <CardHeader><CardTitle class="text-base">{{ group.platform }}</CardTitle><p class="text-sm text-muted-foreground">{{ group.guide }}</p></CardHeader>
          <CardContent class="grid gap-3">
            <div v-for="client in group.clients" :key="client.name" class="flex items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <p class="font-medium">{{ client.name }}</p>
                <p class="text-xs text-muted-foreground">{{ client.note }}</p>
              </div>
              <Button size="sm" variant="outline" as-child><a :href="client.url" target="_blank" rel="noopener noreferrer">下载</a></Button>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card class="mt-6">
        <CardHeader><CardTitle class="text-base">导入订阅教程</CardTitle></CardHeader>
        <CardContent class="space-y-2 text-sm leading-6 text-muted-foreground">
          <p>1. 购买开通后，在订单详情（或交付邮件）里复制你的本站订阅链接。</p>
          <p>2. 打开客户端，找到「订阅 / 配置 / Profiles」入口，选择「从 URL 导入」或「添加订阅」，粘贴链接并确认。</p>
          <p>3. 导入后选择一个节点，开启系统代理/连接即可。节点失效时，在客户端里刷新（更新）订阅，链接不变。</p>
          <p>4. 续费请回本站下单，开通后刷新订阅即可，链接始终不变。</p>
        </CardContent>
      </Card>
    </section>
  <p class="mt-8 text-sm text-muted-foreground">导入遇到问题？<a href="https://t.me/vanyor365" target="_blank" rel="noopener" class="underline">Telegram 咨询 @vanyor365</a></p></main>
</template>

<script setup lang="ts">
import PublicNav from "@/components/storefront/PublicNav.vue";
import StorefrontBrand from "@/components/storefront/StorefrontBrand.vue";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const groups = [
  { platform: "Windows", guide: "新手推荐 Clash Verge，下载后导入订阅链接即可。", clients: [
    { name: "Clash Verge", note: "推荐，界面友好", url: "https://github.com/clash-verge-rev/clash-verge-rev/releases" },
    { name: "v2rayN", note: "经典客户端", url: "https://github.com/2dust/v2rayN/releases" },
  ] },
  { platform: "Android 安卓", guide: "新手推荐 Clash Meta，下载后导入订阅链接即可。", clients: [
    { name: "Clash Meta", note: "推荐", url: "https://github.com/MetaCubeX/ClashMetaForAndroid/releases" },
    { name: "v2rayNG", note: "经典客户端", url: "https://github.com/2dust/v2rayNG/releases" },
  ] },
  { platform: "macOS", guide: "推荐 Clash Verge，Intel 与 Apple 芯片都支持。", clients: [
    { name: "Clash Verge", note: "推荐，支持 Apple 芯片与 Intel", url: "https://github.com/clash-verge-rev/clash-verge-rev/releases" },
  ] },
  { platform: "iPhone / iPad", guide: "需要美区 Apple ID 下载；免费选 Hiddify，付费选 Shadowrocket 小火箭。", clients: [
    { name: "Shadowrocket 小火箭", note: "美区 App Store 付费应用", url: "https://apps.apple.com/us/app/shadowrocket/id932747118" },
    { name: "Hiddify", note: "免费，美区 App Store", url: "https://apps.apple.com/us/app/hiddify-proxy-vpn/id6596777532" },
  ] },
];
</script>
