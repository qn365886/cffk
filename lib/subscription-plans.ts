export interface SubscriptionPlanPeriod { label: string; price: number; suffix: string }
export interface SubscriptionPlan {
  name: string;
  slug: string;
  badge?: string;
  devices: number;
  trafficLine: string;
  periods: SubscriptionPlanPeriod[];
}

export const subscriptionPlans: SubscriptionPlan[] = [
  {
    name: "100G流量订阅", slug: "100g-liu-liang-ding-yue", devices: 8, trafficLine: "每月 100G 流量，按月重置",
    periods: [
      { label: "月付", price: 1.99, suffix: "/月付" },
      { label: "季付", price: 4.99, suffix: "/季付" },
      { label: "半年", price: 9.99, suffix: "/半年" },
      { label: "年付", price: 17.99, suffix: "/年付" },
    ],
  },
  {
    name: "500G流量订阅", slug: "500g-liu-liang-ding-yue", devices: 10, trafficLine: "每月 500G 流量，按月重置",
    periods: [
      { label: "月付", price: 3.49, suffix: "/月付" },
      { label: "季付", price: 9.99, suffix: "/季付" },
      { label: "半年", price: 17.99, suffix: "/半年" },
      { label: "年付", price: 33.99, suffix: "/年付" },
    ],
  },
  {
    name: "1000G流量订阅（王牌）", slug: "1000g-liu-liang-ding-yue-wang-pai", badge: "王牌套餐", devices: 20, trafficLine: "每月 1000G 流量，按月重置",
    periods: [
      { label: "月付", price: 4.99, suffix: "/月付" },
      { label: "季付", price: 12.99, suffix: "/季付" },
      { label: "半年", price: 23.99, suffix: "/半年" },
      { label: "年付", price: 44.99, suffix: "/年付" },
    ],
  },
  {
    name: "一次性1000G流量包", slug: "yi-ci-xing-1000g-liu-liang-bao", devices: 8, trafficLine: "一次性 1000G 流量，不限时间",
    periods: [{ label: "一次性", price: 13.99, suffix: "/一次性" }],
  },
];
