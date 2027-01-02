<template>
  <footer>
    <div class="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <p class="whitespace-pre-wrap">© {{ currentYear }} 365shop</p>
      <nav class="flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
        <a href="/terms" class="hover:text-foreground hover:underline">服务条款</a>
        <a href="/privacy" class="hover:text-foreground hover:underline">隐私政策</a>
        <a href="/refund" class="hover:text-foreground hover:underline">退款政策</a>
        <a href="/aup" class="hover:text-foreground hover:underline">可接受使用政策</a>
        <a href="mailto:qingnanhot@gmail.com" class="hover:text-foreground hover:underline">客服邮箱</a>
        <a href="https://t.me/vanyor365" target="_blank" rel="noopener" class="hover:text-foreground hover:underline">Telegram 咨询</a>
      </nav>
      <DropdownMenu v-if="supportContacts.length > 1">
        <DropdownMenuTrigger as-child>
          <Button type="button" variant="outline" size="sm">
            <HeadphonesIcon data-icon="inline-start" />
            {{ messages.storefront.contactSupport }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-44">
          <DropdownMenuItem v-for="contact in supportContacts" :key="`${contact.label}-${contact.href}`" as-child>
            <a :href="contact.href" target="_blank" rel="noopener noreferrer">{{ contact.label }}</a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <a v-else-if="supportContacts[0]" :href="supportContacts[0].href" class="hover:text-foreground hover:underline" target="_blank" rel="noopener noreferrer">
        {{ supportContacts[0].label }}
      </a>
    </div>
  </footer>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { HeadphonesIcon } from "@lucide/vue";
import { usePageContext } from "vike-vue/usePageContext";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useStorefrontPreferences } from "@/lib/storefront-preferences";
import { pickLocalizedText, type LocalizedText } from "@/lib/i18n/localized-text";

type Site = {
  supportContact: LocalizedText;
  footerText: LocalizedText;
};

type SupportContact = {
  label: string;
  href: string;
};

const pageContext = usePageContext() as unknown as { site: Site };
const site = pageContext.site;
const { messages, locale } = useStorefrontPreferences();
const currentYear = new Date().getFullYear();
const supportContacts = computed<SupportContact[]>(() => pickLocalizedText(site.supportContact, locale.value)
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const separatorIndex = line.indexOf("|");
    const label = separatorIndex >= 0 ? line.slice(0, separatorIndex).trim() : line;
    const address = separatorIndex >= 0 ? line.slice(separatorIndex + 1).trim() : line;
    if (!label || !address) return null;
    return { label, href: address.includes(":") ? address : `mailto:${address}` };
  })
  .filter((contact): contact is SupportContact => contact !== null));
</script>
