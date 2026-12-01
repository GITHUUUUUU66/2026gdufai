<script setup lang="ts">
import QueryPanel from '../components/QueryPanel.vue';
import { computed, onMounted, ref } from 'vue';
import { getStats } from '../api/index';
import type { StatsDimension, StatsResponse } from '../types/contract';
import AmountText from '../components/AmountText.vue';
import EmptyState from '../components/EmptyState.vue';
import LoadingSkeleton from '../components/LoadingSkeleton.vue';

const dimension = ref<StatsDimension>('recent7');
const data = ref<StatsResponse | null>(null);
const netCents = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);
const categoryPeriod = ref('');
let latestRequestId = 0;

const categoryBuckets = computed(() => (data.value?.buckets ?? []).slice().sort((a, b) => b.period.localeCompare(a.period)));
const categoryBucket = computed(() => categoryBuckets.value.find(bucket => bucket.period === categoryPeriod.value));
const categoryBreakdown = computed(() => (categoryBucket.value?.categories ?? [])
  .filter(category => category.kind === 'expense' && category.totalCents > 0)
  .sort((a, b) => b.totalCents - a.totalCents));
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

const maxBucketCents = computed(() => {
  if (!data.value) return 1;
  let maxVal = 1;
  for (const b of data.value.buckets) {
    if (b.expenseCents > maxVal) maxVal = b.expenseCents;
  }
  return maxVal;
});

async function loadStats(): Promise<void> {
  const requestId = ++latestRequestId;
  const requestedDimension = dimension.value;
  loading.value = true;
  error.value = null;
  try {
    const [expenseData, allData] = await Promise.all([
      getStats({ dimension: requestedDimension, direction: 'expense', breakdownBy: 'category' }),
      getStats({ dimension: requestedDimension, direction: 'all' })
    ]);
    if (requestId !== latestRequestId) return;
    data.value = expenseData;
    categoryPeriod.value = (categoryBuckets.value.find(bucket => bucket.categories.length) ?? categoryBuckets.value[0])?.period ?? '';
    netCents.value = allData.summary.netCents;
  } catch (err: unknown) {
    if (requestId !== latestRequestId) return;
    error.value = err instanceof Error ? err.message : '加载统计数据失败';
  } finally {
    if (requestId === latestRequestId) loading.value = false;
  }
}

onMounted(() => {
  void loadStats();
});
</script>

<template>
  <section class="page">
    <div class="toolbar">
      <h1 class="title">消费统计</h1>
      <div class="filter">
        <label for="stats-dim-select">统计维度</label>
        <select id="stats-dim-select" v-model="dimension" @change="loadStats">
          <option value="recent7">近 7 天</option>
          <option value="month">本月</option>
          <option value="day">当日</option>
          <option value="year">年度</option>
        </select>
      </div>
    </div>

    <QueryPanel />
    <LoadingSkeleton v-if="loading" :rows="3" />
    <div v-else-if="error" class="alert-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="btn" @click="loadStats">重试</button>
    </div>
    <EmptyState v-else-if="!data || data.meta.isEmpty" title="当前周期暂无消费统计" hint="有入账记录后将自动生成趋势图" />
    <div v-else class="card">
      <div class="summary-row">
        <span>总支出：<AmountText :cents="data.summary.expenseCents" direction="expense" /></span>
        <span>净收支：<AmountText :cents="netCents" /></span>
        <span>笔数：{{ data.summary.count }} 笔</span>
        <span>最高类别：{{ data.summary.topCategory?.name ?? '—' }}</span>
      </div>
      <div class="chart">
        <div v-for="b in data.buckets" :key="b.period" class="bar-col">
          <div class="bar-track">
            <div class="bar-fill" :style="{ height: `${Math.round((b.expenseCents / maxBucketCents) * 100)}%` }"></div>
          </div>
          <span class="bar-label">{{ b.period.slice(5) || b.period }}</span>
        </div>
      </div>
      <section class="category-chart" aria-labelledby="category-chart-title">
        <div class="toolbar">
          <h2 id="category-chart-title">分类支出</h2>
          <label v-if="categoryBuckets.length > 1" class="filter">
            日期
            <select v-model="categoryPeriod">
              <option v-for="bucket in categoryBuckets" :key="bucket.period" :value="bucket.period">{{ bucket.period }}</option>
            </select>
          </label>
        </div>
        <p v-if="!categoryBreakdown.length" class="category-empty">这一时段暂无分类支出。</p>
        <ol v-else class="category-list">
          <li v-for="category in categoryBreakdown" :key="category.categoryId">
            <div class="category-label">
              <span>{{ category.name }}</span>
              <span class="category-value"><AmountText :cents="category.totalCents" /> · {{ percent.format(category.ratio) }}</span>
            </div>
            <div class="category-track" aria-hidden="true">
              <div :style="{ width: percent.format(category.ratio), backgroundColor: category.color }"></div>
            </div>
          </li>
        </ol>
      </section>
    </div>
  </section>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: var(--space-4); }
.toolbar { display: flex; justify-content: space-between; align-items: center; }
.title { margin: 0; font-size: var(--text-xl); }
.filter { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
.filter select { padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); }
.card { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-4); }
.summary-row { display: flex; flex-wrap: wrap; gap: var(--space-5); font-size: var(--text-sm); }
.chart { display: flex; align-items: flex-end; gap: var(--space-3); height: var(--size-chart-height); padding-top: var(--space-3); }
.bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: var(--space-1); height: 100%; }
.bar-track { flex: 1; width: var(--size-bar-width); background: var(--color-surface-muted); border-radius: var(--radius-sm); display: flex; align-items: flex-end; overflow: hidden; }
.bar-fill { width: 100%; background: var(--color-primary); }
.bar-label { font-size: var(--text-xs); color: var(--color-text-muted); }
.category-chart { display: grid; gap: var(--space-3); border-top: var(--border-width) solid var(--color-border); padding-top: var(--space-4); }
.category-chart h2 { margin: 0; font-size: var(--text-lg); }
.category-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
.category-label { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); overflow-wrap: anywhere; }
.category-value { color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
.category-track { height: 0.5rem; margin-top: var(--space-1); background: var(--color-surface-muted); overflow: hidden; border-radius: var(--radius-pill); }
.category-track div { height: 100%; }
.category-empty { margin: 0; color: var(--color-text-muted); }
.btn { padding: var(--space-1) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); cursor: pointer; }
.alert-error { padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); display: flex; justify-content: space-between; align-items: center; }
</style>
