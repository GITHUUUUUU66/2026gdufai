<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { putBudget } from '../api/index';
import type { BudgetItem, CategoryItem } from '../types/contract';

const props = defineProps<{
  month: string;
  categories: CategoryItem[];
  editing: BudgetItem | null;
}>();

const emit = defineEmits<{ saved: []; cancel: [] }>();
const openAccessPanel = inject<() => void>('openAccessPanel', () => {});

const formScope = ref<'total' | 'category'>('total');
const formCategoryId = ref<number | null>(null);
const formAmountYuan = ref('');
const formThresholds = ref('80,100');
const saving = ref(false);
const actionError = ref<string | null>(null);

const expenseCategories = computed(() =>
  props.categories.filter(category => category.kind === 'expense' && category.isActive),
);

function parseThresholds(raw: string): number[] | null {
  const text = raw.trim();
  if (text === '') return [];
  const values = text.split(/[,，]/).map(part => part.trim()).filter(Boolean)
    .map(part => Number(part.replace(/[%％]$/, '')));
  const unique = [...new Set(values)];
  if (unique.some(value => !Number.isSafeInteger(value) || value < 1 || value > 200) || unique.length > 5) return null;
  return unique.sort((a, b) => a - b);
}

const hasThreshold = (pct: number) => (parseThresholds(formThresholds.value) ?? []).includes(pct);
function toggleThreshold(pct: number, checked: boolean): void {
  const current = parseThresholds(formThresholds.value) ?? [];
  const next = checked ? [...new Set([...current, pct])].sort((a, b) => a - b) : current.filter(v => v !== pct);
  formThresholds.value = next.join(',');
}

function resetForm(): void {
  formScope.value = 'total';
  formCategoryId.value = expenseCategories.value[0]?.id ?? null;
  formAmountYuan.value = '';
  formThresholds.value = '80,100';
  actionError.value = null;
}

async function submit(): Promise<void> {
  if (saving.value) return;
  actionError.value = null;
  const amount = Number(formAmountYuan.value);
  if (!Number.isFinite(amount) || amount <= 0) { actionError.value = '请输入大于 0 的预算金额'; return; }
  const amountCents = Math.round(amount * 100);
  if (amountCents <= 0) { actionError.value = '金额精度不足以形成有效预算'; return; }
  const thresholds = parseThresholds(formThresholds.value);
  if (thresholds === null) { actionError.value = '告警阈值须为 1–200 的整数，最多 5 个'; return; }
  if (formScope.value === 'category' && formCategoryId.value === null) { actionError.value = '请选择类别预算的类别'; return; }

  saving.value = true;
  try {
    await putBudget({
      month: props.month,
      scope: formScope.value,
      categoryId: formScope.value === 'total' ? null : formCategoryId.value,
      amountCents,
      alertThresholds: thresholds,
    });
    resetForm();
    emit('saved');
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    actionError.value = err instanceof Error ? err.message : '保存预算失败';
  } finally {
    saving.value = false;
  }
}

function cancel(): void { resetForm(); emit('cancel'); }

watch(() => props.editing, (budget) => {
  if (budget === null) { resetForm(); return; }
  formScope.value = budget.scope;
  formCategoryId.value = budget.category?.id ?? expenseCategories.value[0]?.id ?? null;
  formAmountYuan.value = (budget.amountCents / 100).toFixed(2);
  formThresholds.value = budget.alertThresholds.join(',');
  actionError.value = null;
}, { immediate: true });

watch(() => props.categories, () => {
  if (formCategoryId.value === null) formCategoryId.value = expenseCategories.value[0]?.id ?? null;
}, { immediate: true });
</script>

<template>
  <form class="budget-form" @submit.prevent="submit">
    <h2 id="budget-dialog-title" class="form-title">{{ editing === null ? '新增预算' : '编辑预算' }}</h2>
    <div class="form-grid">
      <label class="field">
        <span>类型</span>
        <select id="budget-scope" v-model="formScope" :disabled="editing !== null">
          <option value="total">月度总预算</option>
          <option value="category">类别预算</option>
        </select>
      </label>
      <label v-if="formScope === 'category'" class="field">
        <span>类别</span>
        <select id="budget-category" v-model.number="formCategoryId" :disabled="editing !== null">
          <option v-for="category in expenseCategories" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
      </label>
      <label class="field">
        <span>金额（元）</span>
        <input id="budget-amount" v-model="formAmountYuan" type="number" min="0.01" step="0.01" placeholder="1500.00" />
      </label>
    </div>

    <div class="switch-row">
      <label class="switch-label">
        <input type="checkbox" role="switch" :checked="hasThreshold(80)" @change="toggleThreshold(80, ($event.target as HTMLInputElement).checked)" />
        <span>80% 提前提醒</span>
      </label>
      <label class="switch-label">
        <input type="checkbox" role="switch" :checked="hasThreshold(100)" @change="toggleThreshold(100, ($event.target as HTMLInputElement).checked)" />
        <span>100% 用完提醒</span>
      </label>
    </div>

    <details class="threshold-details">
      <summary>自定义告警阈值（按需展开）</summary>
      <label class="field">
        <span>提醒阈值（%）</span>
        <input id="budget-thresholds" v-model="formThresholds" type="text" aria-describedby="budget-threshold-help" />
      </label>
      <p id="budget-threshold-help" class="field-help">多档用逗号分隔，留空关闭提醒。</p>
    </details>

    <p v-if="actionError" class="form-error" role="alert">{{ actionError }}</p>
    <div class="form-actions">
      <button type="submit" class="btn btn-primary" :disabled="saving">{{ saving ? '保存中…' : editing === null ? '新增预算' : '保存修改' }}</button>
      <button type="button" class="btn" :disabled="saving" @click="cancel">取消</button>
    </div>
  </form>
</template>

<style scoped>
.budget-form { display: flex; flex-direction: column; gap: var(--space-3); }
.form-title { margin: 0; font-size: var(--text-lg); }
.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: var(--space-3); }
.field { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); }
.field input, .field select { min-height: var(--size-touch); min-width: 0; padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); background: var(--color-surface); }
.switch-row { display: flex; flex-wrap: wrap; gap: var(--space-3); }
.switch-label { display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--size-touch); font-size: var(--text-sm); cursor: pointer; }
.switch-label input { width: 1.25rem; height: 1.25rem; accent-color: var(--color-primary); }
.threshold-details { border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
.threshold-details summary { cursor: pointer; min-height: var(--size-touch); display: flex; align-items: center; font-size: var(--text-sm); }
.field-help { margin: var(--space-2) 0 0; color: var(--color-text-muted); font-size: var(--text-sm); }
.form-error { margin: 0; color: var(--color-danger); font-size: var(--text-sm); }
.form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.btn-primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
