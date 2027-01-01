<template>
  <LegalPage title="退款政策" :sections="sections" />
</template>

<script setup lang="ts">
import LegalPage from "@/components/storefront/LegalPage.vue";

const sections = [
  {
    "heading": "1. 基本规则",
    "paragraphs": [
      "本站商品为虚拟商品（数字订阅服务），开通交付后不支持无理由退款，请在购买前确认套餐内容与价格。"
    ]
  },
  {
    "heading": "2. 可退款情形",
    "paragraphs": [
      "以下情形可申请退款：订单未开通或未交付；重复付款；因系统原因导致无法交付。"
    ]
  },
  {
    "heading": "3. 部分退款",
    "paragraphs": [
      "已使用的流量或已流逝的时长对应的金额不予退还；符合退款条件的订单按未使用部分比例计算退款金额。"
    ]
  },
  {
    "heading": "4. 退款方式与时效",
    "paragraphs": [
      "退款将原路返回至原支付账户，到账时间以支付机构处理为准。申请退款请通过客服邮箱联系我们并提供订单号。"
    ]
  }
];
</script>
