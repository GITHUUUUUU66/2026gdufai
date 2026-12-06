<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue';
import { patchTransaction, voidTransaction } from '../../api/index';
import type { CategoryItem, PatchedTransaction, TransactionItem } from '../../types/contract';
import { deviceDateTimeLocal, parseDateTime, toDatetimeLocal } from '../../utils/datetime';
import { isPlaceholderMerchant } from '../../utils/merchant';
import { toYuanInput, yuanToCents } from '../../utils/money';

const props = defineProps<{ open: boolean; transaction: TransactionItem | null; categories: CategoryItem[] }>();
const emit = defineEmits<{ close: []; saved: [updated: PatchedTransaction]; voided: [id: string] }>();
const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
type DialogElement = HTMLDialogElement & { showModal?: () => void; close?: () => void; props?: { open?: unknown } };
const dialogRef = ref<DialogElement | null>(null);
const merchant = ref('');
const amountYuan = ref('');
const categoryId = ref<number | null>(null);
const occurredAt = ref('');
const error = ref<string | null>(null);
const saving = ref(false);
const confirmVoid = ref(false);

const expenseCats = computed(() => props.categories.filter(c => c.kind === 'expense' && c.isActive));
const incomeCats = computed(() => props.categories.filter(c => c.kind === 'income' && c.isActive));
const selectedCategory = computed(() => props.categories.find(c => c.id === categoryId.value) ?? null);
const directionSwitchHint = computed(() =>
  Boolean(props.transaction && selectedCategory.value && selectedCategory.value.kind !== props.transaction.direction),
);
const isDialogOpen = (el: DialogElement) => Boolean(el.open || el.props?.open);

watch(() => [props.open, props.transaction] as const, async ([isOpen, tx]) => {
  await nextTick();
  const el = dialogRef.value;
  if (el && isOpen && !isDialogOpen(el)) {
    if (typeof el.showModal === 'function') {
      try { el.showModal(); } catch { el.setAttribute?.('open', ''); }
    } else { el.setAttribute?.('open', ''); }
  } else if (el && !isOpen && isDialogOpen(el)) {
    if (typeof el.close === 'function') {
      try { el.close(); } catch { el.removeAttribute?.('open'); }
    } else { el.removeAttribute?.('open'); }
  }
  if (!isOpen || !tx) return;
  merchant.value = isPlaceholderMerchant(tx.merchant) ? '' : (tx.merchant ?? '');
  amountYuan.value = toYuanInput(tx.amountCents);
  categoryId.value = tx.category?.id ?? props.categories.find(c => c.kind === tx.direction && c.isActive)?.id ?? null;
  occurredAt.value = toDatetimeLocal(tx.occurredAt) || deviceDateTimeLocal();
  error.value = null;
  confirmVoid.value = false;
}, { immediate: true });

async function submit(): Promise<void> {
  if (!props.transaction || saving.value) return;
  error.value = null;
  const tx = props.transaction;
  const trimmedMerchant = merchant.value.trim();
  if (!trimmedMerchant || [...trimmedMerchant].length > 100) {
    error.value = '请填写 1–100 字符的商户名称。'; return;
  }
  const rawAmt = amountYuan.value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmt)) { error.value = '金额请填写大于 0 的元数值（最多两位小数）。'; return; }
  const cents = yuanToCents(rawAmt);
  if (cents === null || cents <= 0 || !Number.isSafeInteger(cents)) { error.value = '请输入大于 0 的合法金额。'; return; }
  const timeParsed = parseDateTime(occurredAt.value);
  if (timeParsed.error || !timeParsed.value) { error.value = '请填写有效的发生时间。'; return; }

  const patch: Record<string, unknown> = {};
  if (trimmedMerchant !== (tx.merchant ?? '').trim()) patch.merchant = trimmedMerchant;
  if (cents !== tx.amountCents) patch.amountCents = cents;
  if (categoryId.value !== null && categoryId.value !== (tx.category?.id ?? null)) patch.categoryId = categoryId.value;
  if (timeParsed.value.slice(0, 16) !== toDatetimeLocal(tx.occurredAt)) patch.occurredAt = timeParsed.value;
  if (Object.keys(patch).length === 0) { emit('close'); return; }

  saving.value = true;
  try {
    const updated = await patchTransaction(tx.id, patch);
    emit('saved', updated);
    emit('close');
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    error.value = err instanceof Error ? err.message : '保存账单修改失败。';
  } finally { saving.value = false; }
}

async function handleVoid(): Promise<void> {
  if (!props.transaction || saving.value) return;
  saving.value = true; error.value = null;
  try {
    await voidTransaction(props.transaction.id);
    emit('voided', props.transaction.id);
    emit('close');
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    error.value = err instanceof Error ? err.message : '作废账单失败。';
  } finally { saving.value = false; }
}
</script>

<template>
  <dialog ref="dialogRef" class="tx-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="tx-edit-title" @close="emit('close')">
    <form v-if="open && transaction" class="tx-edit-form" @submit.prevent="submit">
      <div class="edit-head">
        <h2 id="tx-edit-title">编辑账单</h2>
        <button type="button" class="btn-ghost" @click="emit('close')">取消</button>
      </div>
      <label class="field" for="tx-edit-merchant">
        <span>商户名称</span>
        <input id="tx-edit-merchant" v-model="merchant" maxlength="100" placeholder="请输入商户或消费对象" />
      </label>
      <div class="edit-grid">
        <label class="field" for="tx-edit-amount">
          <span>金额（元）</span>
          <input id="tx-edit-amount" v-model="amountYuan" inputmode="decimal" placeholder="24.50" />
        </label>
        <label class="field" for="tx-edit-category">
          <span>分类</span>
          <select id="tx-edit-category" v-model.number="categoryId">
            <optgroup label="支出类别"><option v-for="c in expenseCats" :key="c.id" :value="c.id">{{ c.name }}</option></optgroup>
            <optgroup label="收入类别"><option v-for="c in incomeCats" :key="c.id" :value="c.id">{{ c.name }}</option></optgroup>
          </select>
        </label>
      </div>
      <p v-if="directionSwitchHint" class="hint-warn">切换至{{ selectedCategory?.kind === 'income' ? '收入' : '支出' }}类别后，保存将同步更新收支方向。</p>
      <label class="field" for="tx-edit-time">
        <span>发生日期与时间</span>
        <input id="tx-edit-time" v-model="occurredAt" type="datetime-local" step="1" />
      </label>
      <p v-if="error" class="alert-err" role="alert">{{ error }}</p>
      <div class="edit-foot">
        <div class="void-zone">
          <button v-if="!confirmVoid" type="button" class="btn-danger" :disabled="saving" @click="confirmVoid = true">作废此账单</button>
          <template v-else>
            <button type="button" class="btn-danger is-solid" :disabled="saving" @click="handleVoid">确认作废</button>
            <button type="button" class="btn-ghost" :disabled="saving" @click="confirmVoid = false">保留</button>
          </template>
        </div>
        <button type="submit" class="btn-primary" :disabled="saving">{{ saving ? '保存中…' : '保存修改' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.tx-edit-dialog { margin: auto; width: min(92vw, 31rem); max-height: calc(100dvh - 2rem); overflow-y: auto; padding: var(--space-5); border-radius: var(--radius-xl); border: var(--border-width) solid rgba(165, 180, 252, 0.28); background: var(--color-modal-bg); backdrop-filter: blur(20px); color: var(--color-text); box-shadow: var(--shadow-md); }
.tx-edit-dialog:not([open]) { display: none; }
.tx-edit-dialog::backdrop { background: var(--color-modal-backdrop); }
.tx-edit-form { display: flex; flex-direction: column; gap: var(--space-3); }
.edit-head, .edit-foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.edit-head h2 { margin: 0; font-size: var(--text-lg); }
.edit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.field { display: flex; flex-direction: column; gap: 6px; font-size: var(--text-sm); }
.field input, .field select { min-height: var(--size-touch); min-width: 0; padding: var(--space-2); border-radius: var(--radius-md); border: var(--border-width) solid rgba(244, 242, 255, 0.16); background: var(--color-input-bg); color: var(--color-text); font: inherit; font-size: var(--text-sm); }
.hint-warn { margin: 0; font-size: var(--text-xs); color: var(--color-warning); }
.alert-err { margin: 0; padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); font-size: var(--text-xs); }
.void-zone { display: flex; gap: var(--space-2); }
.btn-ghost, .btn-danger, .btn-primary { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); font: inherit; font-size: var(--text-sm); cursor: pointer; border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--color-text); }
.btn-danger { color: var(--color-danger); border-color: rgba(243, 163, 163, 0.4); }
.btn-danger.is-solid { background: var(--color-danger); color: var(--cosmos-void); font-weight: 600; }
.btn-primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; padding: var(--space-2) var(--space-4); }
@media (max-width: 600px) { .edit-grid { grid-template-columns: 1fr; } .field input, .field select { font-size: var(--text-base); } }
</style>
