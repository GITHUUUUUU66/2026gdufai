<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { getMonthlyAudit, type MonthlyAuditResult } from '../api/audit';
import { deviceDateKey } from '../utils/datetime';
import { formatCents } from '../utils/money';
import LoadingSkeleton from './LoadingSkeleton.vue';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const todayKey = deviceDateKey();
const previousMonth = (() => {
  const [year, monthNumber] = todayKey.split('-').map(Number);
  const index = year * 12 + monthNumber - 2;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
})();

const month = ref(previousMonth);
const audit = ref<MonthlyAuditResult | null>(null);
const loading = ref(false);
const error = ref<string | null>(null);
let latestRequestId = 0;

async function load(): Promise<void> {
  const requestId = ++latestRequestId;
  loading.value = true;
  error.value = null;
  try {
    const res = await getMonthlyAudit(month.value);
    if (requestId === latestRequestId) audit.value = res;
  } catch (err: unknown) {
    if (requestId !== latestRequestId) return;
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    error.value = err instanceof Error ? err.message : '加载异常审计失败';
  } finally {
    if (requestId === latestRequestId) loading.value = false;
  }
}

function onMonthChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const value = input.value;
  if (!value) return;
  if (value > previousMonth) {
    input.value = month.value;
    error.value = `只能审计已结束的自然月（最晚 ${previousMonth}）`;
    return;
  }
  month.value = value;
  void load();
}

const baselineHint = computed(() => (audit.value ? `基线：最近 ${audit.value.thresholds.baselineMonths} 个有账单月份` : ''));
const thresholdHint = computed(() => {
  const t = audit.value?.thresholds;
  if (!t) return '';
  return `阈值：支出偏高 ≥ ${formatCents(t.expenseMinDeltaCents)} 且 ≥ ${t.expenseMinPercent}%；`
    + `收入偏低 ≥ ${formatCents(t.incomeMinDeltaCents)} 且 ≥ ${t.incomeMinPercent}%；`
    + `新增类别 ≥ ${formatCents(t.newCategoryMinCents)}`;
});
const noFindings = computed(() => !!audit.value && audit.value.status === 'ok'
  && audit.value.expenseAboveMedian.length === 0
  && audit.value.incomeBelowMedian.length === 0
  && audit.value.newIncomeCategories.length === 0);

function signedCents(cents: number | null): string {
  if (cents === null) return '—';
  const sign = cents > 0 ? '+' : cents < 0 ? '-' : '';
  return `${sign}${formatCents(Math.abs(cents))}`;
}

function signedPercent(percent: number | null): string {
  if (percent === null) return '新增类别';
  if (percent === 0) return '0.0%';
  return `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`;
}

/** 汇总行没有可比较的中位数时显示破折号，避免把「基线为 0」误读成新增类别。 */
function summaryPercent(percent: number | null): string {
  return percent === null ? '—' : signedPercent(percent);
}

onMounted(() => { void load(); });
</script>

<template>
  <section class="card audit-card" aria-labelledby="audit-title">
    <header class="audit-head">
      <div>
        <h2 id="audit-title" class="audit-title">月度收支异常</h2>
        <p class="audit-hint">{{ baselineHint }}</p>
        <p v-if="thresholdHint" class="audit-hint">{{ thresholdHint }}</p>
      </div>
      <label class="month-filter">
        <span>审计月</span>
        <input id="audit-month-input" type="month" :value="month" :max="previousMonth" aria-label="审计月份" @change="onMonthChange" />
      </label>
    </header>

    <LoadingSkeleton v-if="loading" :rows="2" />
    <div v-else-if="error" class="alert-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="btn" @click="load">重试</button>
    </div>
    <p v-else-if="audit?.status === 'insufficient_history'" class="audit-hint audit-empty">
      {{ month }} 暂不审计：需要至少 {{ audit.thresholds.minBaselineMonths }} 个月的历史账单（已有 {{ audit.availableBaselineMonths }} 个月）。
    </p>
    <p v-else-if="audit?.status === 'empty_month'" class="audit-hint audit-empty">
      {{ month }} 没有有效账单，暂不生成审计。
    </p>
    <template v-else-if="audit">
      <div class="audit-summary">
        <span class="sum-item">
          支出 {{ formatCents(audit.summary.expense.observedCents) }}
          <small>中位数 {{ formatCents(audit.summary.expense.medianCents) }}</small>
          <em :class="audit.summary.expense.deltaCents && audit.summary.expense.deltaCents > 0 ? 'is-up' : ''">
            {{ signedCents(audit.summary.expense.deltaCents) }}（{{ summaryPercent(audit.summary.expense.deltaPercent) }}）
          </em>
        </span>
        <span class="sum-item">
          收入 {{ formatCents(audit.summary.income.observedCents) }}
          <small>中位数 {{ formatCents(audit.summary.income.medianCents) }}</small>
          <em :class="audit.summary.income.deltaCents && audit.summary.income.deltaCents < 0 ? 'is-down' : ''">
            {{ signedCents(audit.summary.income.deltaCents) }}（{{ summaryPercent(audit.summary.income.deltaPercent) }}）
          </em>
        </span>
      </div>

      <p v-if="noFindings" class="audit-hint audit-empty">审计月未发现明显异常。</p>
      <div v-else class="audit-grid">
        <div class="audit-group">
          <h3 class="group-title">支出高于中位数</h3>
          <ul v-if="audit.expenseAboveMedian.length" class="audit-list">
            <li v-for="item in audit.expenseAboveMedian" :key="`e-${item.categoryId}`">
              <span class="cat-name">{{ item.categoryName }}<small v-if="item.isNew">新增</small></span>
              <span class="cat-values">
                审计月 {{ formatCents(item.observedCents) }} · 中位数 {{ formatCents(item.medianCents) }}
                <em class="is-up">{{ signedCents(item.deltaCents) }}（{{ signedPercent(item.deltaPercent) }}）</em>
              </span>
            </li>
          </ul>
          <p v-else class="audit-hint">无</p>
        </div>

        <div class="audit-group">
          <h3 class="group-title">收入低于中位数</h3>
          <ul v-if="audit.incomeBelowMedian.length" class="audit-list">
            <li v-for="item in audit.incomeBelowMedian" :key="`i-${item.categoryId}`">
              <span class="cat-name">{{ item.categoryName }}</span>
              <span class="cat-values">
                审计月 {{ formatCents(item.observedCents) }} · 中位数 {{ formatCents(item.medianCents) }}
                <em class="is-down">{{ signedCents(item.deltaCents) }}（{{ signedPercent(item.deltaPercent) }}）</em>
              </span>
            </li>
          </ul>
          <p v-else class="audit-hint">无</p>
          <p v-if="audit.newIncomeCategories.length" class="audit-hint">
            新增收入类别：<span v-for="item in audit.newIncomeCategories" :key="`n-${item.categoryId}`">{{ item.categoryName }} {{ formatCents(item.observedCents) }}；</span>
          </p>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.audit-card { display: flex; flex-direction: column; gap: var(--space-3); }
.audit-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.audit-title { margin: 0; font-size: var(--text-base); }
.audit-hint { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); }
.audit-empty { padding: var(--space-2) 0; }
.month-filter { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
.month-filter input { min-height: var(--size-touch); padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font: inherit; font-size: var(--text-sm); background: var(--color-input-bg); color: var(--color-text); }
.audit-summary { display: flex; flex-wrap: wrap; gap: var(--space-4); font-size: var(--text-sm); }
.sum-item { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1); }
.sum-item small { color: var(--color-text-muted); }
.sum-item em { font-style: normal; font-weight: 600; }
.audit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.audit-group { display: flex; flex-direction: column; gap: var(--space-1); }
.group-title { margin: 0; font-size: var(--text-sm); }
.audit-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); }
.audit-list li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1); padding: var(--space-1) 0; border-bottom: var(--border-width) solid var(--color-border); font-size: var(--text-sm); }
.cat-name { font-weight: 600; }
.cat-name small { margin-left: 4px; padding: 0 4px; border-radius: var(--radius-sm); background: var(--color-surface-muted); color: var(--color-text-muted); font-weight: 400; }
.cat-values { color: var(--color-text-muted); }
.cat-values em { font-style: normal; font-weight: 600; }
.is-up { color: var(--color-danger); }
.is-down { color: var(--color-success); }
@media (max-width: 767px) { .audit-grid { grid-template-columns: 1fr; } }
</style>
