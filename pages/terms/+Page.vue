<template>
  <LegalPage title="服务条款" :sections="sections" />
</template>

<script setup lang="ts">
import LegalPage from "@/components/storefront/LegalPage.vue";

const sections = [
  {
    "heading": "1. 服务内容",
    "paragraphs": [
      "365shop 销售网络加速订阅套餐（按流量与时长计费：100G / 500G / 1000G 月度流量套餐，月付、季付、半年付、年付，以及一次性流量包），全部为数字交付。付款后我们将在 2 小时内人工开通，用户通过本站生成的订阅链接在主流客户端（Clash、v2rayN、Shadowrocket 等）导入使用。续费在本站完成，订阅链接保持不变。"
    ]
  },
  {
    "heading": "2. 订单与交付",
    "paragraphs": [
      "下单时请提供有效邮箱，用于接收交付信息与订单查询。游客可凭订单号与邮箱查询订单状态。订阅有效期自交付开通时起算，流量按套餐规则按月重置（一次性流量包除外）。"
    ]
  },
  {
    "heading": "3. 价格与支付",
    "paragraphs": [
      "本站价格以美元标示，支付方式以结账页展示为准，包括国际银行卡、Apple Pay、Google Pay 等。支付由第三方支付服务商处理，我们不收集或存储银行卡号等支付凭证。"
    ]
  },
  {
    "heading": "4. 服务可用性",
    "paragraphs": [
      "我们尽力保障服务稳定，但不保证特定地区、特定时段的绝对可用性。因不可抗力或第三方网络原因导致的中断，我们将通过延长有效期等方式合理补偿。"
    ]
  },
  {
    "heading": "5. 用户义务",
    "paragraphs": [
      "用户应遵守本站可接受使用政策，不得将服务用于违法活动，不得转售、出租或共享订阅链接给他人使用。违反者我们有权暂停或终止服务。"
    ]
  },
  {
    "heading": "6. 退款",
    "paragraphs": [
      "退款规则见本站《退款政策》。"
    ]
  },
  {
    "heading": "7. 责任限制",
    "paragraphs": [
      "在法律允许的范围内，我们不对间接或附带损失承担责任；我们的赔偿上限为用户就受影响订单实际支付的金额。"
    ]
  },
  {
    "heading": "8. 条款变更",
    "paragraphs": [
      "条款变更将在本站公布后生效，继续使用本服务视为接受变更后的条款。"
    ]
  }
];
</script>
