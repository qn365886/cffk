<template>
  <main class="min-h-screen bg-muted/30">
    <header class="fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <StorefrontBrand />
        <PublicNav />
      </div>
    </header>
    <section class="mx-auto max-w-3xl px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28">
      <h1 class="text-2xl font-semibold">{{ title }}</h1>
      <p class="mt-1 text-sm text-muted-foreground">365shop · 生效日期：2027-01-01</p>
      <Card class="mt-6">
        <CardContent class="space-y-5 pt-6 text-sm leading-7 text-muted-foreground">
          <div v-for="section in sections" :key="section.heading">
            <h2 class="mb-1 font-medium text-foreground">{{ section.heading }}</h2>
            <p v-for="paragraph in section.paragraphs" :key="paragraph">{{ paragraph }}</p>
          </div>
          <p>如有疑问，请通过客服邮箱联系我们：<a class="text-foreground underline" href="mailto:qingnanhot@gmail.com">qingnanhot@gmail.com</a></p>
        </CardContent>
      </Card>
    </section>
  </main>
</template>

<script setup lang="ts">
import PublicNav from "@/components/storefront/PublicNav.vue";
import StorefrontBrand from "@/components/storefront/StorefrontBrand.vue";
import { Card, CardContent } from "@/components/ui/card";

defineProps<{
  title: string;
  sections: { heading: string; paragraphs: string[] }[];
}>();
</script>
