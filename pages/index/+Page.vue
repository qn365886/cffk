<template>
  <main class="flex min-h-screen flex-col bg-muted/30">
    <header class="fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <a href="/" class="flex min-w-0 items-center gap-2 font-semibold">
          <img :src="brandLogoUrl" :alt="`${site.name} Logo`" class="size-9 shrink-0 rounded-md object-contain" />
          <span class="truncate">{{ site.name }}</span>
        </a>
        <div class="flex shrink-0 items-center gap-2">
          <PublicNav />
        </div>
      </div>
    </header>

    <section class="border-b bg-background pt-16">
      <div class="mx-auto max-w-6xl px-5 py-8">
        <div v-if="localizedNotice" class="flex min-w-0 items-start gap-2 text-sm leading-6 text-muted-foreground">
          <InfoIcon class="mt-1 size-4 shrink-0 text-foreground" />
          <p class="m-0 whitespace-pre-wrap">{{ localizedNotice }}</p>
        </div>
        <p v-else class="text-sm text-muted-foreground">{{ localizedSubtitle || messages.storefront.fallbackSubtitle }}</p>
      </div>
    </section>

    <SubscriptionPlans />

    <div class="flex-1" />
    <StorefrontFooter />

    <Dialog :open="noticePopupOpen" @update:open="closeNoticePopup">
      <DialogContent class="max-w-lg">
        <DialogHeader>
          <DialogTitle>{{ messages.storefront.noticeTitle }}</DialogTitle>
        </DialogHeader>
        <p class="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{{ localizedNotice }}</p>
        <DialogFooter>
          <DialogClose as-child><Button type="button" class="w-full">{{ messages.common.close }}</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>

  </main>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from "vue";
import { InfoIcon } from "@lucide/vue";
import logoUrl from "@/assets/logo.svg?url";
import { useData } from "vike-vue/useData";
import { usePageContext } from "vike-vue/usePageContext";
import PublicNav from "@/components/storefront/PublicNav.vue";
import SubscriptionPlans from "@/components/storefront/SubscriptionPlans.vue";
import StorefrontFooter from "@/components/storefront/StorefrontFooter.vue";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Data } from "./+data.server";
import { useStorefrontPreferences } from "@/lib/storefront-preferences";
import { pickLocalizedText, type LocalizedNullableText } from "@/lib/i18n/localized-text";
import { readCookieValue } from "@/lib/i18n/locale";
import { noticeVersion } from "@/lib/notice-version";
import { hasShownNoticePopupThisLoad, markNoticePopupShownThisLoad } from "@/lib/notice-popup-session";

type Site = {
  name: string;
  subtitle: LocalizedNullableText;
  logo: string | null;
  notice: LocalizedNullableText;
  noticePopupMode: "off" | "once" | "always";
  showStockCount?: boolean;

  footerText: LocalizedNullableText;
};

useData<Data>();
const pageContext = usePageContext() as unknown as { site: Site; urlParsed?: { search?: Record<string, string | undefined> } };
const site = pageContext.site;
const { messages, locale } = useStorefrontPreferences();
const localizedNotice = computed(() => (site.notice ? pickLocalizedText(site.notice, locale.value) : ""));
const localizedSubtitle = computed(() => (site.subtitle ? pickLocalizedText(site.subtitle, locale.value) : ""));
const noticePopupMode = site.noticePopupMode;
const noticeCookieName = "storefront-notice-seen";
const noticePopupOpen = ref(false);

function writeNoticeSeen() {
  const text = localizedNotice.value.trim();
  if (!text || typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${noticeCookieName}=${noticeVersion(text)}; path=/; max-age=31536000; samesite=lax${secure}`;
}
function closeNoticePopup(open: boolean) {
  noticePopupOpen.value = open;
  if (!open && noticePopupMode === "once") writeNoticeSeen();
}
onMounted(() => {
  const text = localizedNotice.value.trim();
  if (noticePopupMode === "off" || !text) return;
  if (noticePopupMode === "always") {
    if (hasShownNoticePopupThisLoad()) return;
    markNoticePopupShownThisLoad();
    noticePopupOpen.value = true;
    return;
  }
  if (readCookieValue(document.cookie, noticeCookieName) !== noticeVersion(text)) noticePopupOpen.value = true;
});
const brandLogoUrl = computed(() => site.logo || logoUrl);
</script>

