<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { putBudget } from '../api/index';
import type { BudgetItem, CategoryItem } from '../types/contract';
import { yuanToCents } from '../utils/money';

const props = defineProps<{ month: string; categories: CategoryItem[]; editing: BudgetItem | null }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const openAccessPanel = inject<() => void>('openAccessPanel', () => {});

const formScope = ref<'total' | 'category'>('total');
const formCategoryId = ref<number | null>(null);
const formAmountYuan = ref('');
const earlyEnabled = ref(true);
const earlyInput = ref('80');
const fullEnabled = ref(true);
const fullInput = ref('100');
const extraThresholds = ref<Array<{ id: number; value: string }>>([]); let extraThresholdSeq = 0;
const toExtraRows = (values: readonly number[]) => values.map(value => ({ id: extraThresholdSeq++, value: String(value) }));
const saving = ref(false); const actionError = ref<string | null>(null);

const expenseCategories = computed(() => props.categories.filter(c => c.kind === 'expense' && c.isActive));

function validateThreshold(enabled: boolean, raw: string): { valid: boolean; value: number | null; error: string | null } {
  if (!enabled) return { valid: true, value: null, error: null };
  const text = raw.trim().replace(/[%％]$/, '');
  if (!/^\d+$/.test(text)) return { valid: false, value: null, error: '阈值须为 0–200 的整数' };
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n < 0 || n > 200) return { valid: false, value: null, error: '阈值必须在 0–200 之间' };
  return { valid: true, value: n, error: null };
}

const earlyCheck = computed(() => validateThreshold(earlyEnabled.value, String(earlyInput.value ?? '')));
const fullCheck = computed(() => validateThreshold(fullEnabled.value, String(fullInput.value ?? '')));
const extraChecks = computed(() => extraThresholds.value.map(row =>
  row.value.trim() === '' ? { valid: true, value: null, error: null } : validateThreshold(true, row.value)));
const amountError = computed(() => {
  const raw = String(formAmountYuan.value ?? '').trim();
  if (!raw) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return '预算金额请填写最多两位小数的正数';
  const cents = yuanToCents(raw);
  return cents === null || cents <= 0 ? '请输入大于 0 的预算金额' : null;
});
const activeThresholds = computed(() => [...new Set([earlyCheck.value, fullCheck.value, ...extraChecks.value]
  .filter(check => check.valid && check.value !== null && check.value > 0).map(check => check.value as number))].sort((a, b) => a - b));
const thresholdError = computed(() => earlyCheck.value.error ?? fullCheck.value.error
  ?? extraChecks.value.find(check => check.error)?.error
  ?? (activeThresholds.value.length > 5 ? '告警阈值去重后最多 5 个' : null));
const hasZeroHint = computed(() => (earlyEnabled.value && earlyCheck.value.value === 0)
  || (fullEnabled.value && fullCheck.value.value === 0) || extraChecks.value.some(check => check.value === 0));
const canSubmit = computed(() => {
  const raw = String(formAmountYuan.value ?? '').trim();
  const cents = yuanToCents(raw);
  if (!raw || amountError.value || cents === null || cents <= 0) return false;
  if (!earlyCheck.value.valid || !fullCheck.value.valid || extraChecks.value.some(check => !check.valid)) return false;
  return activeThresholds.value.length <= 5 && (formScope.value !== 'category' || formCategoryId.value !== null);
});

function resetForm(): void {
  formScope.value = 'total'; formCategoryId.value = expenseCategories.value[0]?.id ?? null; formAmountYuan.value = '';
  earlyEnabled.value = true; earlyInput.value = '80'; fullEnabled.value = true; fullInput.value = '100';
  extraThresholds.value = []; actionError.value = null;
}

function removeExtraThreshold(id: number): void { extraThresholds.value = extraThresholds.value.filter(row => row.id !== id); }

async function submit(): Promise<void> {
  if (saving.value) return;
  actionError.value = null;
  if (amountError.value) { actionError.value = amountError.value; return; }
  const cents = yuanToCents(String(formAmountYuan.value ?? '').trim());
  if (cents === null || cents <= 0) { actionError.value = '请输入大于 0 的预算金额'; return; }
  if (thresholdError.value) { actionError.value = thresholdError.value; return; }
  if (formScope.value === 'category' && formCategoryId.value === null) { actionError.value = '请选择类别预算的类别'; return; }
  const alertThresholds = activeThresholds.value;
  saving.value = true;
  try {
    await putBudget({ month: props.month, scope: formScope.value, categoryId: formScope.value === 'total' ? null : formCategoryId.value, amountCents: cents, alertThresholds });
    resetForm(); emit('saved');
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    actionError.value = err instanceof Error ? err.message : '保存预算失败';
  } finally { saving.value = false; }
}

function cancel(): void { resetForm(); emit('cancel'); }

watch(() => props.editing, (budget) => {
  if (budget === null) { resetForm(); return; }
  formScope.value = budget.scope;
  formCategoryId.value = budget.category?.id ?? expenseCategories.value[0]?.id ?? null;
  formAmountYuan.value = (budget.amountCents / 100).toFixed(2);
  const sorted = [...budget.alertThresholds].sort((a, b) => a - b);
  if (sorted.length === 0) {
    earlyEnabled.value = false; earlyInput.value = '80';
    fullEnabled.value = false; fullInput.value = '100';
    extraThresholds.value = [];
  } else {
    const under100 = sorted.filter(v => v < 100);
    const has100 = sorted.includes(100);
    const over100 = sorted.filter(v => v > 100);
    if (under100.length > 0) {
      earlyEnabled.value = true; earlyInput.value = String(under100[0]);
      if (has100) { fullEnabled.value = true; fullInput.value = '100'; extraThresholds.value = toExtraRows([...under100.slice(1), ...over100]); }
      else if (under100.length >= 2) { fullEnabled.value = true; fullInput.value = String(under100[1]); extraThresholds.value = toExtraRows([...under100.slice(2), ...over100]); }
      else { fullEnabled.value = false; fullInput.value = '100'; extraThresholds.value = toExtraRows(over100); }
    } else {
      earlyEnabled.value = false; earlyInput.value = '80';
      fullEnabled.value = has100; fullInput.value = '100';
      extraThresholds.value = toExtraRows(over100);
    }
  }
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
          <option value="total">月度总预算</option><option value="category">类别预算</option>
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

    <div class="threshold-rows">
      <div class="threshold-row">
        <label class="switch-label">
          <input id="budget-early-toggle" v-model="earlyEnabled" type="checkbox" role="switch" />
          <span>提前告警阈值</span>
        </label>
        <div class="pct-input-wrap">
          <input id="budget-early-threshold" v-model="earlyInput" type="number" min="0" max="200" step="1" :disabled="!earlyEnabled" aria-label="提前告警阈值百分比" />
          <span>%</span>
        </div>
      </div>
      <div class="threshold-row">
        <label class="switch-label">
          <input id="budget-full-toggle" v-model="fullEnabled" type="checkbox" role="switch" />
          <span>用完告警阈值</span>
        </label>
        <div class="pct-input-wrap">
          <input id="budget-full-threshold" v-model="fullInput" type="number" min="0" max="200" step="1" :disabled="!fullEnabled" aria-label="用完告警阈值百分比" />
          <span>%</span>
        </div>
      </div>
      <div v-for="(row, index) in extraThresholds" :key="row.id" class="threshold-row">
        <span class="switch-label">附加阈值</span>
        <div class="pct-input-wrap">
          <input :id="`budget-extra-threshold-${index}`" v-model="row.value" type="number" min="0" max="200" step="1" /><span>%</span><button :id="`budget-extra-remove-${index}`" type="button" class="btn btn-remove" @click="removeExtraThreshold(row.id)">删除</button>
        </div>
      </div>
      <p class="field-help">{{ extraThresholds.length > 0 ? '附加阈值可修改或删除，留空或设为 0 不提交。' : '' }}{{ hasZeroHint ? '0% 表示关闭该项提醒；输入范围为 0–200 整数。' : '支持直接修改 0–200 整数；取消勾选或设为 0 可关闭对应提醒。' }}</p>
    </div>

    <p v-if="amountError || thresholdError || actionError" class="form-error" role="alert">{{ amountError ?? thresholdError ?? actionError }}</p>
    <div class="form-actions">
      <button type="submit" class="btn btn-primary" :disabled="saving || !canSubmit">{{ saving ? '保存中…' : editing === null ? '新增预算' : '保存修改' }}</button>
      <button type="button" class="btn" :disabled="saving" @click="cancel">取消</button>
    </div>
  </form>
</template>

<style scoped>
.budget-form { display: flex; flex-direction: column; gap: var(--space-3); color: var(--color-text); }
.form-title { margin: 0; font-size: var(--text-lg); }
.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: var(--space-3); }
.field { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); }
.field input, .field select { min-height: var(--size-touch); min-width: 0; padding: var(--space-2); border: var(--border-width) solid rgba(244, 242, 255, 0.16); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); background: var(--color-input-bg); color: var(--color-text); }
.threshold-rows { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.02); }
.threshold-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
.switch-label { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 36px; font-size: var(--text-sm); cursor: pointer; }
.switch-label input { width: 1.2rem; height: 1.2rem; accent-color: var(--color-primary); }
.pct-input-wrap { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-sm); color: var(--cosmos-slate); }
.pct-input-wrap input { width: 5.2rem; min-height: 36px; padding: 4px 8px; border-radius: var(--radius-sm); border: var(--border-width) solid rgba(244, 242, 255, 0.16); background: var(--color-input-bg); color: var(--color-text); font: inherit; text-align: right; }
.pct-input-wrap input:disabled { opacity: 0.45; }
.field-help { margin: 2px 0 0; color: var(--color-text-muted); font-size: var(--text-xs); }
.form-error { margin: 0; color: var(--color-danger); font-size: var(--text-sm); }
.form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: rgba(255, 255, 255, 0.05); color: var(--color-text); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.btn-primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; } .btn-remove { min-height: 30px; padding: 2px 8px; font-size: var(--text-xs); }</style>
