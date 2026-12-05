<script setup lang="ts">
import { computed, inject, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import type { CaptureDraft } from '@gduf/capture-flow';
import { importBatch } from '../../api/index';
import { useAuthSession } from '../../composables/useAuthSession';
import { useCategories } from '../../composables/useCategories';
import { captureContextKey, useCaptureFlow } from '../../composables/useCaptureFlow';
import type { PatchedTransaction, TransactionItem } from '../../types/contract';
import { deviceDateTimeLocal, subscribeDeviceDateRefresh } from '../../utils/datetime';
import { formatCents } from '../../utils/money';
import { findPossibleDuplicate } from '../capture/possibleDuplicate';
import TransactionEditDialog from '../transactions/TransactionEditDialog.vue';
import {
  applyPatchedInlineRow, buildInlineEditTx, buildInlineImportBatch,
  createInlineDraftStates, formatInlineFeedbackError, toPendingCaptureDrafts, type InlineDraftItemState,
} from './inline-draft-state';

const props = defineProps<{ drafts: CaptureDraft[]; states?: InlineDraftItemState[]; messageId?: string }>();
const router = inject(routerKey, null);
const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const hasProvider = inject(captureContextKey, null);
const captureFlow = hasProvider ? useCaptureFlow() : null;
const auth = useAuthSession();
const { categories, loadCategories } = useCategories();

const localRows = reactive<InlineDraftItemState[]>([]);
const rows = computed(() => props.states ?? localRows);
const hasPending = computed(() => rows.value.some(r => r.result?.status !== 'confirmed' && r.result?.status !== 'duplicate'));
const editTarget = ref<{ idx: number; tx: TransactionItem } | null>(null);
const duplicateNotices = reactive<Record<string, { match: TransactionItem | null }>>({});
const duplicateChecks = new Map<string, AbortController>();
onBeforeUnmount(() => { for (const ctrl of duplicateChecks.values()) ctrl.abort(); duplicateChecks.clear(); });

watch(() => [props.states, props.drafts, props.messageId] as const, ([ext, list, msgId]) => {
  if (!ext) localRows.splice(0, localRows.length, ...createInlineDraftStates(msgId ?? 'local', list));
  const activeIds = new Set(rows.value.map(r => r.recordId));
  for (const id of Object.keys(duplicateNotices)) if (!activeIds.has(id)) delete duplicateNotices[id];
  for (const [id, ctrl] of duplicateChecks.entries()) if (!activeIds.has(id)) { ctrl.abort(); duplicateChecks.delete(id); }
}, { immediate: true });

const clearDuplicate = (recordId: string) => { delete duplicateNotices[recordId]; };
const syncUntouchedTimes = () => {
  const nowStr = deviceDateTimeLocal();
  for (const r of rows.value) {
    if (!r.occurredAtTouched && r.result?.status !== 'confirmed' && r.result?.status !== 'duplicate') r.occurredAt = nowStr;
  }
};
const stopClockSync = subscribeDeviceDateRefresh(syncUntouchedTimes);
onBeforeUnmount(stopClockSync);

function fillNow(row: InlineDraftItemState): void {
  row.occurredAt = deviceDateTimeLocal();
  row.occurredAtTouched = true;
  row.error = null;
  clearDuplicate(row.recordId);
}

async function confirmOne(idx: number, acceptPossibleDuplicate = false): Promise<void> {
  const row = rows.value[idx];
  if (!row || row.saving || row.result?.status === 'confirmed' || row.result?.status === 'duplicate') return;
  row.error = null;
  const built = buildInlineImportBatch(row, auth.currentUserId.value);
  if (!built.batch) { row.error = built.error ?? '请核对草稿信息。'; return; }
  row.saving = true;
  try {
    if (!acceptPossibleDuplicate) {
      duplicateChecks.get(row.recordId)?.abort();
      const controller = new AbortController();
      duplicateChecks.set(row.recordId, controller);
      try {
        const draft = toPendingCaptureDrafts([row])[0];
        const match = draft ? await findPossibleDuplicate([draft], controller.signal) : null;
        if (controller.signal.aborted) return;
        if (match) { duplicateNotices[row.recordId] = { match }; return; }
      } catch {
        if (controller.signal.aborted) return;
        duplicateNotices[row.recordId] = { match: null };
        return;
      } finally {
        if (duplicateChecks.get(row.recordId) === controller) duplicateChecks.delete(row.recordId);
      }
    }
    clearDuplicate(row.recordId);
    const first = (await importBatch(built.batch)).results[0];
    if (!first) throw new Error('未返回入库回执。');
    row.result = first;
    if (first.status !== 'confirmed' && first.status !== 'duplicate') row.error = formatInlineFeedbackError(first);
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    row.error = err instanceof Error ? err.message : '入库失败，请重试。';
  } finally { row.saving = false; }
}

async function openEdit(idx: number): Promise<void> {
  const row = rows.value[idx];
  const tx = row ? buildInlineEditTx(row) : null;
  if (!tx) return;
  await loadCategories();
  editTarget.value = { idx, tx };
}

function onPatched(updated: PatchedTransaction): void {
  const row = editTarget.value ? rows.value[editTarget.value.idx] : undefined;
  if (row) applyPatchedInlineRow(row, updated);
}

function onVoided(): void {
  if (!editTarget.value) return;
  const row = rows.value[editTarget.value.idx];
  if (row) row.voided = true;
}

function goCapturePage(): void {
  const pending = toPendingCaptureDrafts(rows.value);
  if (pending.length) captureFlow?.prepare(pending);
  void router?.push('/capture');
}
</script>

<template>
  <div class="inline-drafts">
    <div v-for="(row, idx) in rows" :key="idx" class="draft-item">
      <div v-if="row.result?.status === 'confirmed' || row.result?.status === 'duplicate'" class="confirmed-box" role="status">
        <span>{{ row.voided ? '已作废该账单' : row.result.status === 'duplicate' ? '已沿用原账单' : '已入库' }} · {{ row.merchant || row.rawText }} · ¥{{ row.amount }}</span>
        <div class="confirmed-actions">
          <span v-if="row.result.category" class="cat-tag">{{ row.result.category.name }}</span>
          <button v-if="!row.voided && row.result.transactionId" type="button" class="mini-btn" @click="openEdit(idx)">修改账单</button>
        </div>
      </div>
      <template v-else>
        <div class="draft-grid">
          <label><span>金额(元)</span><input v-model="row.amount" inputmode="decimal" placeholder="20.00" @input="clearDuplicate(row.recordId)" /></label>
          <label><span>方向</span>
            <select v-model="row.direction" @change="clearDuplicate(row.recordId)"><option :value="null">未知</option><option value="expense">支出</option><option value="income">收入</option></select>
          </label>
          <label><span>商户</span><input v-model="row.merchant" placeholder="商户名称" @input="clearDuplicate(row.recordId)" /></label>
          <label>
            <span class="time-label">时间 <button type="button" class="now-btn" @click="fillNow(row)">设为此刻</button></span>
            <input v-model="row.occurredAt" type="datetime-local" @input="row.occurredAtTouched = true; clearDuplicate(row.recordId)" @change="row.occurredAtTouched = true; clearDuplicate(row.recordId)" />
          </label>
          <label class="span-2"><span>备注/原文</span><input v-model="row.rawText" @input="clearDuplicate(row.recordId)" /></label>
        </div>
        <div v-if="duplicateNotices[row.recordId]" class="draft-dup" role="alert">
          <p v-if="duplicateNotices[row.recordId]!.match">这笔可能已入账：{{ duplicateNotices[row.recordId]!.match!.merchant || duplicateNotices[row.recordId]!.match!.rawText }} · {{ formatCents(duplicateNotices[row.recordId]!.match!.amountCents) }}。请核对后再入库。</p>
          <p v-else>暂时无法核对重复账单，请先检查账单列表或仍然入库。</p>
          <div class="dup-actions">
            <button type="button" class="mini-btn" @click="clearDuplicate(row.recordId)">返回核对</button>
            <button type="button" class="mini-btn" @click="confirmOne(idx, true)">仍然入库</button>
          </div>
        </div>
        <p v-if="row.error" class="draft-err" role="alert">{{ row.error }}</p>
        <div v-if="!duplicateNotices[row.recordId]" class="draft-actions">
          <button type="button" class="confirm-btn" :disabled="row.saving" @click="confirmOne(idx)">{{ row.saving ? '入库中…' : '确认入库' }}</button>
        </div>
      </template>
    </div>
    <a v-if="hasPending" href="/capture" class="draft-link" @click.prevent="goCapturePage">前往智能记账核对并提交 →</a>
    <TransactionEditDialog :open="editTarget !== null" :transaction="editTarget?.tx ?? null" :categories="categories" @close="editTarget = null" @saved="onPatched" @voided="onVoided" />
  </div>
</template>

<style scoped>
.inline-drafts { display: flex; flex-direction: column; gap: 8px; padding-top: var(--space-2); border-top: var(--border-width) solid var(--color-border); }
.draft-item { padding: 10px; border-radius: var(--radius-md); background: rgba(255, 255, 255, 0.03); border: var(--border-width) solid rgba(244, 242, 255, 0.12); display: flex; flex-direction: column; gap: 8px; }
.draft-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.draft-grid label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--cosmos-slate); min-width: 0; }
.time-label { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
.now-btn { padding: 0 6px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(199, 231, 255, 0.25); background: rgba(165, 180, 252, 0.12); color: var(--cosmos-ice); font: inherit; font-size: 10px; cursor: pointer; }
.draft-grid .span-2 { grid-column: 1 / -1; }
.draft-grid input, .draft-grid select { width: 100%; min-height: 34px; min-width: 0; padding: 4px 8px; border-radius: var(--radius-sm); border: var(--border-width) solid var(--color-border); background: var(--color-input-bg); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); }
.draft-actions, .confirmed-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.confirm-btn, .mini-btn { min-height: 32px; padding: 4px 12px; border-radius: var(--radius-pill); border: 0; background: var(--color-primary); color: var(--color-primary-contrast); font: inherit; font-size: var(--text-xs); font-weight: 600; cursor: pointer; }
.mini-btn { background: rgba(165, 180, 252, 0.16); color: var(--cosmos-lunar); border: var(--border-width) solid rgba(165, 180, 252, 0.32); }
.confirmed-box { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; font-size: var(--text-xs); color: var(--color-success); }
.cat-tag { padding: 2px 8px; border-radius: var(--radius-pill); background: rgba(125, 226, 176, 0.14); color: var(--color-success); }
.draft-err { margin: 0; font-size: var(--text-xs); color: var(--color-danger); }
.draft-dup { padding: 8px; border-radius: var(--radius-sm); background: var(--color-warning-bg); color: var(--color-warning); font-size: var(--text-xs); display: flex; flex-direction: column; gap: 6px; } .draft-dup p { margin: 0; } .dup-actions { display: flex; gap: 8px; }
.draft-link { align-self: flex-start; font-size: var(--text-xs); font-weight: 600; color: var(--color-primary); text-decoration: none; }
@media (max-width: 600px) { .draft-grid { grid-template-columns: 1fr; } .draft-grid input, .draft-grid select { min-height: var(--size-touch); font-size: var(--text-base); } }
</style>
