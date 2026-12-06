<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { routerKey } from 'vue-router';
import { getLiabilityBalance } from '../api/index';
import type { LiabilityBalance } from '../types/contract';
import { formatCents } from '../utils/money';

const router = inject(routerKey, null);
const openAccessPanel = inject<(hint?: string) => void>('openAccessPanel', () => {});

const data = ref<LiabilityBalance | null>(null);
const error = ref<string | null>(null);
const loading = ref(true);

const hasDebt = computed(() => (data.value?.totalCents ?? 0) > 0);
const detailText = computed(() => {
  if (!data.value) return '';
  return `贷款 ${formatCents(data.value.loanCents)} · 借款 ${formatCents(data.value.borrowingCents)}`;
});
const countText = computed(() => {
  const total = (data.value?.openLoanCount ?? 0) + (data.value?.openBorrowingCount ?? 0);
  return total > 0 ? `${total} 笔未结清` : '已全部结清';
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    data.value = await getLiabilityBalance();
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === 'UNAUTHORIZED') {
      openAccessPanel('查看负债余额需要登录。');
      return;
    }
    error.value = '暂时无法读取负债余额';
  } finally {
    loading.value = false;
  }
}

function openDetails(): void {
  if (!hasDebt.value) return;
  void router?.push('/transactions?entryType=loan');
}

onMounted(() => { void load(); });
</script>

<template>
  <button type="button" class="kpi-card liability-card" aria-label="当前负债" :aria-busy="loading" @click="openDetails">
    <span class="kpi-label">当前负债</span>
    <strong v-if="loading" class="kpi-val">—</strong>
    <strong v-else-if="error" class="kpi-val kpi-error">{{ error }}</strong>
    <strong v-else-if="hasDebt" class="kpi-val">{{ formatCents(data?.totalCents ?? 0) }}</strong>
    <strong v-else class="kpi-val">¥0.00 · 无未结清负债</strong>
    <span v-if="hasDebt" class="kpi-sub">{{ detailText }}</span>
    <span v-if="hasDebt" class="kpi-sub">{{ countText }}</span>
    <span v-else-if="!loading && !error" class="kpi-sub">仅统计未结清本金，不含利息</span>
  </button>
</template>

<style scoped>
.liability-card {
  display: flex; flex-direction: column; gap: 2px; min-width: 0; width: 100%;
  text-align: left; font: inherit; color: inherit; cursor: pointer;
  background: var(--color-surface); border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md); padding: var(--space-3);
}
.liability-card:hover { border-color: var(--color-border-strong, var(--color-primary)); }
.kpi-label { font-size: var(--text-xs); color: var(--color-text-muted); }
.kpi-val { font-size: var(--text-base); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kpi-error { color: var(--color-danger); font-size: var(--text-sm); white-space: normal; }
.kpi-sub { font-size: var(--text-xs); color: var(--color-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
