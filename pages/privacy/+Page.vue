<template>
  <LegalPage title="隐私政策" :sections="sections" />
</template>

<script setup lang="ts">
import LegalPage from "@/components/storefront/LegalPage.vue";

const sections = [
  {
    "heading": "1. 我们收集的信息",
    "paragraphs": [
      "邮箱地址、订单信息、支付状态，以及维持服务运行所必需的设备与访问日志。我们不收集银行卡号等支付凭证，支付信息由第三方支付服务商处理。"
    ]
  },
  {
    "heading": "2. 信息用途",
    "paragraphs": [
      "用于订单交付与查询、续费提醒、客服支持及安全风控。"
    ]
  },
  {
    "heading": "3. 信息共享",
    "paragraphs": [
      "仅在履约必需的范围内与支付服务商等第三方共享必要信息。我们不出售用户个人信息。"
    ]
  },
  {
    "heading": "4. 存储与安全",
    "paragraphs": [
      "数据存储于境外服务器，我们采取加密传输、访问控制等合理安全措施保护信息。"
    ]
  },
  {
    "heading": "5. 用户权利",
    "paragraphs": [
      "用户可通过客服邮箱申请查询、更正或删除其个人信息，我们将在合理期限内处理。"
    ]
  },
  {
    "heading": "6. Cookie",
    "paragraphs": [
      "本站仅使用维持登录状态与购物功能所必需的 Cookie。"
    ]
  }
];
</script>
