<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { routerKey } from 'vue-router';
import { getStats } from '../api/index';
import type { StatsDimension, StatsResponse } from '../types/contract';
import { deviceDateKey } from '../utils/datetime';
import { formatCents } from '../utils/money';
import AmountText from '../components/AmountText.vue';
import EmptyState from '../components/EmptyState.vue';
import LoadingSkeleton from '../components/LoadingSkeleton.vue';
import StatsLiabilityCard from '../components/StatsLiabilityCard.vue';
import QueryPanel from '../components/QueryPanel.vue';
import StatsAuditCard from '../components/StatsAuditCard.vue';
import StatsCategoryPanel from '../components/StatsCategoryPanel.vue';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const router = inject(routerKey, null);
const today = deviceDateKey();
const dimension = ref<StatsDimension>('recent7');
const selectedDate = ref(today);
const selectedMonth = ref(today.slice(0, 7));
const selectedYear = ref(today.slice(0, 4));
const activeTab = ref<'category' | 'trend'>('category');
const trendSeries = ref<'all' | 'expense' | 'income'>('all');
const data = ref<StatsResponse | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
const categoryPeriod = ref('');
let latestRequestId = 0;

const categoryBuckets = computed(() =>
  (data.value?.buckets ?? []).slice().sort((a, b) => b.period.localeCompare(a.period)),
);

const maxBucketCents = computed(() => {
  if (!data.value) return 1;
  let maxVal = 1;
  for (const b of data.value.buckets) {
    if (trendSeries.value !== 'income' && b.expenseCents > maxVal) maxVal = b.expenseCents;
    if (trendSeries.value !== 'expense' && b.incomeCents > maxVal) maxVal = b.incomeCents;
  }
  return maxVal;
});

async function loadStats(): Promise<void> {
  const requestId = ++latestRequestId;
  const dim = dimension.value;
  loading.value = true;
  error.value = null;
  try {
    const res = await getStats({
      dimension: dim,
      direction: 'all',
      breakdownBy: 'category',
      ...(dim === 'day' ? { date: selectedDate.value } : {}),
      ...(dim === 'month' ? { month: selectedMonth.value } : {}),
      ...(dim === 'year' ? { year: selectedYear.value } : {}),
    });
    if (requestId !== latestRequestId) return;
    data.value = res;
    categoryPeriod.value = (categoryBuckets.value.find(b => b.categories.length) ?? categoryBuckets.value[0])?.period ?? '';
  } catch (err: unknown) {
    if (requestId !== latestRequestId) return;
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    error.value = err instanceof Error ? err.message : '加载统计数据失败';
  } finally {
    if (requestId === latestRequestId) loading.value = false;
  }
}

onMounted(() => { void loadStats(); });
</script>

<template>
  <section class="page">
    <div class="toolbar">
      <h1 class="title">消费统计</h1>
      <div class="filter-group">
        <label class="filter">
          <span>统计维度</span>
          <select id="stats-dim-select" v-model="dimension" @change="loadStats">
            <option value="recent7">近 7 天</option><option value="month">按月</option>
            <option value="day">按日</option><option value="year">按年</option>
          </select>
        </label>
        <input v-if="dimension === 'day'" id="stats-date-input" v-model="selectedDate" type="date" class="period-input" @change="loadStats" />
        <input v-else-if="dimension === 'month'" id="stats-month-input" v-model="selectedMonth" type="month" class="period-input" @change="loadStats" />
        <input v-else-if="dimension === 'year'" id="stats-year-input" v-model="selectedYear" type="number" min="2000" max="2099" class="period-input" @change="loadStats" />
      </div>
    </div>

    <StatsAuditCard />

    <LoadingSkeleton v-if="loading" :rows="3" />
    <div v-else-if="error" class="alert-error" role="alert">
      <span>{{ error }}</span><button type="button" class="btn" @click="loadStats">重试</button>
    </div>
    <EmptyState v-else-if="!data || data.meta.isEmpty" title="当前周期暂无消费统计" hint="有入账记录后将自动生成分类与趋势图" />
    <template v-else>
      <div class="kpi-grid">
        <div class="kpi-card"><span class="kpi-label">总支出</span><strong class="kpi-val"><AmountText :cents="data.summary.expenseCents" direction="expense" /></strong></div>
        <div class="kpi-card"><span class="kpi-label">总收入</span><strong class="kpi-val"><AmountText :cents="data.summary.incomeCents" direction="income" /></strong></div>
        <div class="kpi-card"><span class="kpi-label">净收支</span><strong class="kpi-val"><AmountText :cents="data.summary.netCents" /></strong></div>
        <StatsLiabilityCard />
        <div class="kpi-card"><span class="kpi-label">笔数</span><strong class="kpi-val">{{ data.summary.count }} 笔</strong></div>
        <div class="kpi-card"><span class="kpi-label">最高支出类别</span><strong class="kpi-val">{{ data.summary.topCategory?.name ?? '—' }}</strong></div>
      </div>

      <div class="card">
        <div class="tab-bar">
          <div class="segmented" role="radiogroup" aria-label="统计视图">
            <label class="seg-option" :class="{ 'is-active': activeTab === 'category' }">
              <input type="radio" name="stats-view-tab" value="category" :checked="activeTab === 'category'" @change="activeTab = 'category'" /><span>分类</span>
            </label>
            <label class="seg-option" :class="{ 'is-active': activeTab === 'trend' }">
              <input type="radio" name="stats-view-tab" value="trend" :checked="activeTab === 'trend'" @change="activeTab = 'trend'" /><span>趋势</span>
            </label>
          </div>
          <div v-if="activeTab === 'trend'" class="trend-controls">
            <span class="legend-item"><i class="dot-exp" aria-hidden="true"></i>支出</span>
            <span class="legend-item"><i class="dot-inc" aria-hidden="true"></i>收入</span>
            <select v-model="trendSeries" class="series-select" aria-label="趋势显示系列">
              <option value="all">支出 + 收入对比</option><option value="expense">仅看支出</option><option value="income">仅看收入</option>
            </select>
          </div>
        </div>

        <StatsCategoryPanel v-if="activeTab === 'category'" v-model:period="categoryPeriod" :buckets="categoryBuckets" />
        <div v-else class="chart" :class="{ 'is-single': data.buckets.length === 1 }">
          <div v-for="b in data.buckets" :key="b.period" class="bar-col">
            <div class="bar-pair">
              <div v-if="trendSeries !== 'income'" class="bar-track" :title="`${b.period} 支出 ${formatCents(b.expenseCents)}`">
                <div class="bar-fill is-exp" :style="{ height: `${Math.round((b.expenseCents / maxBucketCents) * 100)}%` }"></div>
              </div>
              <div v-if="trendSeries !== 'expense'" class="bar-track" :title="`${b.period} 收入 ${formatCents(b.incomeCents)}`">
                <div class="bar-fill is-inc" :style="{ height: `${Math.round((b.incomeCents / maxBucketCents) * 100)}%` }"></div>
              </div>
            </div>
            <span class="bar-label">{{ b.period.slice(5) || b.period }}</span>
          </div>
        </div>
      </div>
    </template>

    <div class="query-wrap">
      <QueryPanel />
      <a href="/" class="assistant-entry" @click.prevent="router?.push('/')">前往首页 AI 对话 →</a>
    </div>
  </section>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: var(--space-4); }
.toolbar, .tab-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.title { margin: 0; font-size: var(--text-xl); }
.filter-group, .trend-controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.filter { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
.filter select, .period-input, .series-select { min-height: var(--size-touch); padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-sm); background: var(--color-input-bg); color: var(--color-text); }
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr)); gap: var(--space-2); }
.kpi-card { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-1); }
.kpi-label { font-size: var(--text-xs); color: var(--color-text-muted); }
.kpi-val { font-size: var(--text-base); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card, .query-wrap { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-4); }
.segmented { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--space-1); background: var(--color-surface-muted); border-radius: var(--radius-md); gap: var(--space-1); }
.seg-option { position: relative; min-height: var(--size-touch); padding: 0 var(--space-4); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-muted); }
.seg-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg-option.is-active { background: var(--color-primary-soft); color: var(--cosmos-lunar); font-weight: 600; box-shadow: var(--shadow-sm); }
.legend-item { display: inline-flex; align-items: center; gap: 5px; font-size: var(--text-xs); color: var(--color-text-muted); }
.dot-exp, .dot-inc { width: 8px; height: 8px; border-radius: 2px; }
.dot-exp, .bar-fill.is-exp { background: var(--color-primary); }
.dot-inc, .bar-fill.is-inc { background: var(--color-success); }
.chart { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); align-items: end; gap: var(--space-2); height: var(--size-chart-height); padding-top: var(--space-3); }
.chart.is-single { display: flex; justify-content: center; }
.bar-col { min-width: 0; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); height: 100%; }
.bar-pair { flex: 1; display: flex; align-items: flex-end; justify-content: center; gap: 4px; width: 100%; }
.bar-track { height: 100%; width: min(46%, 18px); background: var(--color-surface-muted); border-radius: var(--radius-sm); display: flex; align-items: flex-end; overflow: hidden; }
.bar-fill { width: 100%; }
.bar-label { font-size: var(--text-xs); color: var(--color-text-muted); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.assistant-entry { align-self: flex-start; font-size: var(--text-sm); color: var(--color-primary); text-decoration: none; font-weight: 600; }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: var(--color-text); font: inherit; cursor: pointer; }
.alert-error { padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); display: flex; justify-content: space-between; align-items: center; }
@media (max-width: 767px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
