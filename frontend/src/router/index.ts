import { createMemoryHistory, createRouter, createWebHistory, type RouteRecordRaw, type RouterHistory } from 'vue-router';
import HomeView from '../views/HomeView.vue';
import CaptureView from '../views/CaptureView.vue';
import TransactionsView from '../views/TransactionsView.vue';
import StatsView from '../views/StatsView.vue';
import BudgetView from '../views/BudgetView.vue';
import AssistantView from '../views/AssistantView.vue';

/** 全站唯一同源路由表；测试与生产共享，避免假路由分叉。 */
export const appRoutes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView, meta: { requiresApi: false, title: '首页' } },
  { path: '/capture', name: 'capture', component: CaptureView, meta: { requiresApi: true, title: '智能记账' } },
  { path: '/transactions', name: 'transactions', component: TransactionsView, meta: { requiresApi: true, title: '账单明细' } },
  { path: '/stats', name: 'stats', component: StatsView, meta: { requiresApi: true, title: '消费统计' } },
  { path: '/budget', name: 'budget', component: BudgetView, meta: { requiresApi: true, title: '月度预算' } },
  { path: '/assistant', name: 'assistant', component: AssistantView, meta: { requiresApi: true, title: 'AI 助手' } },
];

/** 创建应用路由实例，Node 测试环境可显式传入 createMemoryHistory()。 */
export function createAppRouter(
  history: RouterHistory = typeof window !== 'undefined' && typeof window.location !== 'undefined'
    ? createWebHistory()
    : createMemoryHistory(),
  routes: RouteRecordRaw[] = appRoutes,
) {
  return createRouter({ history, routes });
}

export default createAppRouter();
