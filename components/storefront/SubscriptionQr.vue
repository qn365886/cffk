<template>
  <div v-if="subUrl" class="flex flex-wrap items-center gap-4 rounded-md border bg-background p-4">
    <img :src="`${subUrl}/qr.png`" alt="订阅二维码" class="size-36 shrink-0" />
    <div class="min-w-0 text-sm">
      <p class="font-medium">扫码导入订阅</p>
      <p class="mt-1 text-muted-foreground">用客户端扫描二维码，或复制订阅链接从 URL 导入。</p>
      <button type="button" class="mt-2 cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted" @click="copy">{{ copied ? "已复制" : "复制订阅链接" }}</button>
    </div>
  </div>
</template>
<script lang="ts" setup>
import { computed, ref } from "vue";
const props = defineProps<{ text: string }>();
const subUrl = computed(() => props.text.match(/https:\/\/[^\s]+\/sub\/[A-Za-z0-9_-]+/)?.[0] ?? "");
const copied = ref(false);
async function copy() { await navigator.clipboard.writeText(subUrl.value); copied.value = true; setTimeout(() => (copied.value = false), 2000); }
</script>
