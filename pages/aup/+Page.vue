<template>
  <LegalPage title="可接受使用政策" :sections="sections" />
</template>

<script setup lang="ts">
import LegalPage from "@/components/storefront/LegalPage.vue";

const sections = [
  {
    "heading": "1. 合法使用",
    "paragraphs": [
      "本服务用于合法的网络访问与加速用途。用户应遵守其所在地法律法规，并对通过本服务进行的一切活动负责。本服务不以绕过任何法律限制为宣传或承诺。"
    ]
  },
  {
    "heading": "2. 禁止行为",
    "paragraphs": [
      "禁止将本服务用于：违法活动；攻击、入侵或干扰他人系统与网络；发送垃圾信息；侵犯知识产权；转售、出租或共享订阅；绕过本服务的技术限制或滥用流量。"
    ]
  },
  {
    "heading": "3. 违规处理",
    "paragraphs": [
      "我们不对用户传输的内容进行审查，但保留在收到合法通知或发现明显违规行为时暂停或终止服务的权利。终止服务后的费用按《退款政策》处理。"
    ]
  }
];
</script>
