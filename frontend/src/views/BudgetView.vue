<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue';
import { deleteBudget, getBudgets } from '../api/index';
import { useCategories } from '../composables/useCategories';
import type { BudgetItem } from '../types/contract';
import { deviceDateKey } from '../utils/datetime';
import AmountText from '../components/AmountText.vue';
import BudgetEmailSettings from '../components/BudgetEmailSettings.vue';
import BudgetForm from '../components/BudgetForm.vue';
import EmptyState from '../components/EmptyState.vue';
import LevelBadge from '../components/LevelBadge.vue';
import LoadingSkeleton from '../components/LoadingSkeleton.vue';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const { categories, loadCategories } = useCategories();
const month = ref(deviceDateKey().slice(0, 7));
const budgets = ref<BudgetItem[]>([]);
type DialogEl = HTMLDialogElement & { showModal?: () => void; close?: () => void; props?: { open?: unknown } };
const editing = ref<BudgetItem | null>(null);
const formDialog = ref<DialogEl | null>(null);
const isDialogOpen = (el: DialogEl) => Boolean(el.open || el.props?.open);
const loading = ref(false);
const error = ref<string | null>(null);
const actionError = ref<string | null>(null);
const pendingDeleteId = ref<number | null>(null);
const deletingId = ref<number | null>(null);
let latestBudgetRequest = 0;

const sortedBudgets = computed(() =>
  [...budgets.value].sort((a, b) => (a.scope === 'total' ? -1 : b.scope === 'total' ? 1 : a.id - b.id)),
);

/** 按分精确计算并向下取整，避免 79.99% 四舍五入成 80% 而状态仍显示“正常”。 */
function usagePercent(budget: BudgetItem): number {
  if (budget.amountCents <= 0) return 0;
  return Math.min(100, Math.floor((budget.spentCents / budget.amountCents) * 100));
}

function openDialog(): void {
  const el = formDialog.value;
  if (!el || isDialogOpen(el)) return;
  if (typeof el.showModal === 'function') {
    try { el.showModal(); } catch { el.setAttribute?.('open', ''); }
  } else { el.setAttribute?.('open', ''); }
}

function closeDialog(): void {
  editing.value = null;
  const el = formDialog.value;
  if (!el || !isDialogOpen(el)) return;
  if (typeof el.close === 'function') {
    try { el.close(); } catch { el.removeAttribute?.('open'); }
  } else { el.removeAttribute?.('open'); }
}

watch(month, () => {
  closeDialog();
  pendingDeleteId.value = null;
  actionError.value = null;
  void loadBudgets();
});

async function loadBudgets(): Promise<void> {
  const requestedMonth = month.value;
  const request = ++latestBudgetRequest;
  error.value = null;
  if (!requestedMonth) {
    budgets.value = [];
    loading.value = false;
    return;
  }
  loading.value = true;
  const isCurrent = () => request === latestBudgetRequest && month.value === requestedMonth;
  try {
    const items = await getBudgets(requestedMonth);
    if (isCurrent()) budgets.value = items;
  } catch (err: unknown) {
    if (!isCurrent()) return;
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    error.value = err instanceof Error ? err.message : '加载预算数据失败';
  } finally {
    if (isCurrent()) loading.value = false;
  }
}

function startCreate(): void { editing.value = null; actionError.value = null; openDialog(); }
function startEdit(budget: BudgetItem): void { editing.value = budget; actionError.value = null; openDialog(); }
async function onSaved(): Promise<void> { closeDialog(); await loadBudgets(); }

async function removeBudget(budget: BudgetItem): Promise<void> {
  actionError.value = null;
  deletingId.value = budget.id;
  try {
    await deleteBudget(budget.id);
    if (editing.value?.id === budget.id) closeDialog();
    await loadBudgets();
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    actionError.value = err instanceof Error ? err.message : '删除预算失败';
  } finally {
    deletingId.value = null;
    pendingDeleteId.value = null;
  }
}

onMounted(() => { void loadCategories(); void loadBudgets(); });
</script>

<template>
  <section class="page">
    <div class="toolbar">
      <h1 class="title">月度预算</h1>
      <div class="toolbar-actions">
        <label class="filter">
          <span>月份</span>
          <input id="budget-month-input" v-model="month" type="month" />
        </label>
        <button type="button" class="btn btn-primary" :disabled="!month" @click="startCreate">新增预算</button>
      </div>
    </div>

    <BudgetEmailSettings />
    <p v-if="actionError" class="alert-error" role="alert">{{ actionError }}</p>
    <EmptyState v-if="!month" title="请选择月份" hint="选定月份后可查看或设置预算" />
    <LoadingSkeleton v-else-if="loading" :rows="3" />
    <div v-else-if="error" class="alert-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="btn" @click="loadBudgets">重试</button>
    </div>
    <EmptyState v-else-if="sortedBudgets.length === 0" title="该月份暂未设置预算" hint="点击上方新增预算，或切换其他月份查看">
      <template #action>
        <button type="button" class="btn btn-primary" @click="startCreate">设置本月预算</button>
      </template>
    </EmptyState>
    <div v-else class="grid">
      <article v-for="b in sortedBudgets" :key="b.id" class="card" :class="{ 'card-total': b.scope === 'total' }">
        <div class="card-head">
          <strong>{{ b.scope === 'total' ? '月度总预算' : (b.category?.name ?? '—') }}</strong>
          <LevelBadge :level="b.level" :remaining-cents="b.remainingCents" />
        </div>
        <div class="card-nums">
          <span>已用：<AmountText :cents="b.spentCents" /></span>
          <span>预算：<AmountText :cents="b.amountCents" /></span>
          <span>{{ b.remainingCents < 0 ? '超出' : '剩余' }}：<AmountText :cents="Math.abs(b.remainingCents)" /></span>
        </div>
        <div class="progress-track" role="progressbar" :aria-valuenow="usagePercent(b)" aria-valuemin="0" aria-valuemax="100" :aria-label="`${b.scope === 'total' ? '月度总预算' : (b.category?.name ?? '类别')}使用进度`">
          <div class="progress-fill" :class="`fill-${b.level}`" :style="{ width: `${usagePercent(b)}%` }"></div>
        </div>
        <div class="card-foot">
          <span class="thresholds">告警阈值：{{ b.alertThresholds.length > 0 ? b.alertThresholds.map(value => `${value}%`).join(' / ') : '已关闭' }}</span>
          <div class="card-actions">
            <button type="button" class="btn" @click="startEdit(b)">编辑</button>
            <template v-if="pendingDeleteId === b.id">
              <button type="button" class="btn btn-danger" :disabled="deletingId === b.id" @click="removeBudget(b)">
                {{ deletingId === b.id ? '删除中…' : '确认删除' }}
              </button>
              <button type="button" class="btn" :disabled="deletingId === b.id" @click="pendingDeleteId = null">取消</button>
            </template>
            <button v-else type="button" class="btn btn-danger" @click="pendingDeleteId = b.id">删除</button>
          </div>
        </div>
      </article>
    </div>

    <dialog ref="formDialog" class="budget-dialog" role="dialog" aria-modal="true" aria-labelledby="budget-dialog-title" @close="closeDialog">
      <BudgetForm v-if="month" :key="month" :month="month" :categories="categories" :editing="editing" @saved="onSaved" @cancel="closeDialog" />
    </dialog>
  </section>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: var(--space-4); }
.toolbar, .toolbar-actions { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.title { margin: 0; font-size: var(--text-xl); }
.filter { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
.filter input { min-height: var(--size-touch); padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); background: var(--color-input-bg); color: var(--color-text); }
.alert-error { padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.card { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); }
.card-total { grid-column: 1 / -1; box-shadow: var(--shadow-sm); }
.card-head, .card-foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.card-nums { display: flex; flex-wrap: wrap; gap: var(--space-3); font-size: var(--text-sm); }
.progress-track { height: var(--size-progress-height); background: var(--color-surface-muted); border-radius: var(--radius-pill); overflow: hidden; }
.progress-fill { height: 100%; background: var(--color-primary); transition: width var(--motion-base) ease; }
.fill-near { background: var(--color-warning); }
.fill-over { background: var(--color-danger); }
.thresholds { font-size: var(--text-xs); color: var(--color-text-muted); }
.card-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.btn-primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
.btn-danger { color: var(--color-danger); border-color: var(--color-danger); }
.budget-dialog { margin: auto; box-sizing: border-box; width: min(92vw, 34rem); max-height: calc(100dvh - 2rem); overflow-y: auto; padding: var(--space-5); border: var(--border-width) solid rgba(165, 180, 252, 0.24); border-radius: var(--radius-xl); background: var(--color-modal-bg); backdrop-filter: blur(20px); color: var(--color-text); box-shadow: var(--shadow-md); }
.budget-dialog:not([open]) { display: none; }
.budget-dialog::backdrop { background: var(--color-modal-backdrop); }
@media (max-width: 767px) { .grid { grid-template-columns: 1fr; } }
</style>
