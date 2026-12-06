<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import type { CaptureDraft, CaptureSnapshot } from '@gduf/capture-flow';
import { recognize } from '../api/capture';
import { isMockEnabled } from '../api/request';
import { useCaptureFlow } from '../composables/useCaptureFlow';
import { useCategories } from '../composables/useCategories';
import type { PatchedTransaction, TransactionItem } from '../types/contract';
import { deviceDateKey, deviceDateTimeLocal, parseDateTime, subscribeDeviceDateRefresh } from '../utils/datetime';
import { parseLocalCaptureText } from '../utils/local-capture-parser';
import { yuanToCents, centsToYuanNumber } from '../utils/money';
import CaptureAttachmentEntry from '../components/capture/CaptureAttachmentEntry.vue';
import CaptureConfirmDialogs from '../components/capture/CaptureConfirmDialogs.vue';
import CaptureDraftCard from '../components/capture/CaptureDraftCard.vue';
import CaptureRecognizer from '../components/capture/CaptureRecognizer.vue';
import RecordingTree from '../components/capture/RecordingTree.vue';
import { applyManualCaptureOverrides, buildConfirmedEditTx, createSampleDrafts, draftFromRecord, withDefaultDeviceOccurredAt } from '../components/capture/capture-form';
import { usePossibleDuplicateReview } from '../components/capture/possibleDuplicate';
import TransactionEditDialog from '../components/transactions/TransactionEditDialog.vue';

const { snapshot, inputError, canPrepare, voidedIds, prepare, update, confirm, discard, patchConfirmed, markVoided } = useCaptureFlow();
const { checkingDuplicates, duplicateNotice, reviewThenConfirm } = usePossibleDuplicateReview(snapshot, confirm);
const { categories, loadCategories } = useCategories();
const router = inject(routerKey, null);
const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const showEntry = ref(snapshot.value.phase === 'empty'); const entryMode = ref<'manual' | 'ai'>('manual');
const rawText = ref(''); const amountInput = ref(''); const merchantInput = ref('');
const occurredAtInput = ref(deviceDateTimeLocal()); const occurredAtTouched = ref(false);
const direction = ref<CaptureDraft['direction']>(null); const formError = ref<string | null>(null); const parsing = ref(false);
const invalidRows = ref<Record<string, string>>({}); const activeFollowupId = ref<string | null>(null);
const discardRequested = ref(false); const discardAcknowledged = ref(false);
const editingConfirmed = ref<{ recordId: string; tx: TransactionItem } | null>(null);
let parseAbort: AbortController | undefined;
const recognizingFollowup = computed(() => activeFollowupId.value !== null);
const busy = computed(() => snapshot.value.phase === 'submitting');
const retrying = computed(() => snapshot.value.phase === 'retry');
const pendingCount = computed(() => snapshot.value.records.filter(r => !r.result || r.result.status === 'pending_followup').length);
const recordedBatchId = computed(() => {
  const { phase, batchId, records } = snapshot.value;
  if ((phase !== 'complete' && phase !== 'pending_followup') || !records.some(r => r.result?.status === 'confirmed' || r.result?.status === 'duplicate')) return null;
  return voidedIds.value.size > 0 ? `${batchId ?? 'batch'}:void:${voidedIds.value.size}` : batchId;
});
const isMock = isMockEnabled();
const syncUntouchedTime = () => { if (!occurredAtTouched.value) occurredAtInput.value = deviceDateTimeLocal(); };
watch(() => snapshot.value.phase, (phase) => { discardRequested.value = false; discardAcknowledged.value = false; if (phase !== 'empty') showEntry.value = false; });
watch(showEntry, (visible) => { if (visible) syncUntouchedTime(); });
const stopClockSync = subscribeDeviceDateRefresh(syncUntouchedTime);
onMounted(syncUntouchedTime);
onBeforeUnmount(() => { parseAbort?.abort(); stopClockSync(); });

function resetDeviceTime(): void { occurredAtInput.value = deviceDateTimeLocal(); occurredAtTouched.value = false; }
function prepareManual(): Promise<void> | void {
  formError.value = null;
  const text = rawText.value.trim();
  const rawAmount = amountInput.value.trim();
  if (!text) { formError.value = '请填写原始文本。'; return; }
  const rawTime = parseDateTime(occurredAtInput.value);
  if (occurredAtTouched.value && rawTime.error) { formError.value = rawTime.error; return; }
  const customTime = occurredAtTouched.value ? rawTime.value : null;
  const overrides = { merchant: merchantInput.value.trim() || null, direction: direction.value, occurredAt: customTime };
  if (!rawAmount) {
    const today = deviceDateKey();
    if (isMock) { acceptDrafts(applyManualCaptureOverrides([parseLocalCaptureText(text, today)], overrides)); return; }
    parsing.value = true; parseAbort?.abort(); const ctrl = new AbortController(); parseAbort = ctrl;
    return recognize(text, ctrl.signal).then(drafts => { if (!ctrl.signal.aborted) acceptDrafts(applyManualCaptureOverrides(drafts, overrides)); })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') { openAccessPanel(); formError.value = '请先验证访问令牌后再解析。'; return; }
        acceptDrafts(applyManualCaptureOverrides([parseLocalCaptureText(text, today)], overrides));
      }).finally(() => { if (parseAbort === ctrl) parsing.value = false; });
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmount)) { formError.value = '金额请填写最多两位小数的元数值，未知时留空。'; return; }
  const cents = yuanToCents(rawAmount);
  if (cents === null || !Number.isSafeInteger(cents)) { formError.value = '金额超出可处理范围，请核对。'; return; }
  syncUntouchedTime();
  const resolvedTime = customTime ?? parseDateTime(occurredAtInput.value);
  if (typeof resolvedTime !== 'string' && resolvedTime.error) { formError.value = resolvedTime.error; return; }
  acceptDrafts([{ amount: centsToYuanNumber(cents), ...overrides, occurredAt: typeof resolvedTime === 'string' ? resolvedTime : resolvedTime.value, confidence: null, rawText: rawText.value, modality: 'text', sourceRef: null }]);
}
function acceptDrafts(drafts: CaptureDraft[]): void { if (prepare(withDefaultDeviceOccurredAt(drafts))) { invalidRows.value = {}; formError.value = null; showEntry.value = false; } }
function prepareSamples(): void { acceptDrafts(createSampleDrafts()); }
function setFollowupWorking(id: string, working: boolean): void { if (working) activeFollowupId.value = id; else if (activeFollowupId.value === id) activeFollowupId.value = null; }
async function confirmDrafts(acceptPossibleDuplicate = false): Promise<void> {
  if (busy.value || checkingDuplicates.value || recognizingFollowup.value || !canPrepare.value || Object.keys(invalidRows.value).length) return;
  await reviewThenConfirm(acceptPossibleDuplicate);
}
function edit(recordId: string, patch: Partial<CaptureDraft> | null, error: string | null): void {
  if (recognizingFollowup.value) return;
  const errors = { ...invalidRows.value };
  if (error) errors[recordId] = error; else delete errors[recordId];
  if (patch && !update(recordId, patch)) errors[recordId] = inputError.value ?? '请核对字段。';
  invalidRows.value = errors;
}
function newEntry(): void {
  const phase = snapshot.value.phase;
  if ((phase !== 'empty' && phase !== 'draft' && phase !== 'complete') || (phase !== 'empty' && !discard())) return;
  showEntry.value = true; rawText.value = ''; amountInput.value = ''; merchantInput.value = ''; resetDeviceTime(); direction.value = null;
  formError.value = null; invalidRows.value = {}; discardRequested.value = false; discardAcknowledged.value = false;
}
function discardRetry(): void { if (retrying.value && !busy.value && discardAcknowledged.value && discard()) newEntry(); }
async function openEditConfirmed(row: CaptureSnapshot['records'][number]): Promise<void> {
  const tx = buildConfirmedEditTx(row);
  if (!tx) return;
  await loadCategories();
  editingConfirmed.value = { recordId: row.record.recordId, tx };
}
function onConfirmedPatched(updated: PatchedTransaction): void { patchConfirmed(updated); formError.value = `已修改账单 ${updated.id}（${updated.merchant ?? '未填商户'}）`; }
function onConfirmedVoided(id: string): void { markVoided(id); formError.value = '已作废该账单'; }
function reeditRejected(row: CaptureSnapshot['records'][number]): void {
  if (snapshot.value.phase === 'complete' && discard()) acceptDrafts([draftFromRecord(row.record)]);
}
defineExpose({ acceptDrafts });
</script>

<template>
  <section class="page">
    <div class="head">
      <div class="head-row"><h1 class="title">智能记账 · 解析与批量核对台</h1><a href="/" class="home-chat-link" @click.prevent="router?.push('/')">去首页 AI 对话边聊边记 →</a></div>
      <p class="hint">{{ isMock ? '演示模式：输入“中午吃饭花了 20 块”可自动解析金额与时间；数据仅保存在本次会话。' : '真实模式：支持 AI 解析文字/语音/小票，核对后安全入库。' }}</p>
    </div>
    <p v-if="!canPrepare" class="alert" role="alert">真实记账尚未接入登录会话，暂不能提交。</p>
    <template v-if="showEntry">
      <div class="segmented" role="radiogroup" aria-label="录入方式">
        <label class="seg-option" :class="{ 'is-active': entryMode === 'manual' }"><input type="radio" name="cap-entry-mode" value="manual" :checked="entryMode === 'manual'" @change="entryMode = 'manual'" /><span>文字智能解析</span></label>
        <label class="seg-option" :class="{ 'is-active': entryMode === 'ai' }"><input type="radio" name="cap-entry-mode" value="ai" :checked="entryMode === 'ai'" @change="entryMode = 'ai'" /><span>语音 / 图片识别</span></label>
      </div>
      <form class="entry" :hidden="entryMode !== 'manual'" @submit.prevent="prepareManual">
        <h2>准备文字草稿</h2>
        <div class="core-fields">
          <label for="cap-raw">原始文本<input id="cap-raw" v-model="rawText" placeholder="例如：中午吃饭花了 20 块" /></label>
          <label for="cap-amount">金额（元，留空自动解析）<input id="cap-amount" v-model="amountInput" inputmode="decimal" placeholder="24.50" /></label>
        </div>
        <div class="date-row"><label class="date-field" for="cap-time"><span class="date-head">发生日期与时间（默认登录设备时间）<button type="button" class="sync-btn" @click="resetDeviceTime">同步此刻</button></span><input id="cap-time" v-model="occurredAtInput" type="datetime-local" step="1" @input="occurredAtTouched = true" @change="occurredAtTouched = true" /></label></div>
        <details class="more-fields"><summary>更多选项（方向 / 商户）</summary>
          <div class="fields">
            <label for="cap-dir">收支方向<select id="cap-dir" v-model="direction"><option :value="null">自动推断/未知</option><option value="expense">支出</option><option value="income">收入</option></select></label>
            <label for="cap-merchant">商户（留空自动解析）<input id="cap-merchant" v-model="merchantInput" /></label>
          </div>
        </details>
        <p v-if="formError" class="alert" role="alert">{{ formError }}</p>
        <div class="actions"><button type="submit" class="primary" :disabled="!canPrepare || parsing">{{ parsing ? '智能解析中…' : '智能解析并生成草稿' }}</button><button type="button" :disabled="!canPrepare || parsing" @click="prepareSamples">载入两条虚构示例</button></div>
      </form>
      <div class="ai-entry" :hidden="entryMode !== 'ai'">
        <CaptureAttachmentEntry v-if="isMock" :disabled="!canPrepare" @drafts="acceptDrafts" />
        <CaptureRecognizer v-else :disabled="!canPrepare" @drafts="acceptDrafts" />
      </div>
    </template>
    <template v-else>
      <p v-if="snapshot.phase === 'draft'" class="hint">请核对以下 {{ snapshot.records.length }} 条草稿。点击确认之前不会提交。</p>
      <p v-if="snapshot.phase === 'pending_followup'" class="hint">请补充对应记录；已完成的记录不会重复提交。</p>
      <p v-if="formError" class="hint" role="status">{{ formError }}</p>
      <template v-for="(row, index) in snapshot.records" :key="row.record.recordId">
        <CaptureDraftCard :row="row" :index="index" :locked="busy || retrying || checkingDuplicates || recognizingFollowup" :can-reedit-rejected="snapshot.phase === 'complete'" :voided="row.result?.transactionId ? voidedIds.has(row.result.transactionId) : false" allow-confirmed-edit @change="edit" @edit-confirmed="openEditConfirmed" @reedit-rejected="reeditRejected" />
        <CaptureRecognizer v-if="!isMock && snapshot.phase === 'pending_followup' && row.result?.status === 'pending_followup'" :row="row" :disabled="!canPrepare || checkingDuplicates || (recognizingFollowup && activeFollowupId !== row.record.recordId)" @working="setFollowupWorking(row.record.recordId, $event)" @patch="update" />
      </template>
      <div v-if="snapshot.error" class="alert" role="alert">{{ snapshot.error }}。可修正访问令牌后重试原提交；原草稿暂不能修改。</div>
      <CaptureConfirmDialogs :retrying="retrying" :busy="busy" :duplicate-notice="duplicateNotice" v-model:discard-requested="discardRequested" v-model:discard-acknowledged="discardAcknowledged" @discard-retry="discardRetry" @clear-duplicate="duplicateNotice = null" @confirm-duplicate="confirmDrafts(true)" />
      <div class="actions sticky-actions">
        <button v-if="snapshot.phase !== 'complete' && !duplicateNotice" class="primary" type="button" :disabled="busy || checkingDuplicates || recognizingFollowup || !canPrepare || Object.keys(invalidRows).length > 0" @click="confirmDrafts()">
          {{ busy ? '提交中…' : checkingDuplicates ? '核对账单中…' : recognizingFollowup ? '等待识别补充说明…' : retrying ? '重试原提交' : snapshot.phase === 'pending_followup' ? `确认补充并重发 ${pendingCount} 条` : `确认并提交 ${pendingCount} 条` }}
        </button>
        <button v-if="snapshot.phase === 'complete' || snapshot.phase === 'draft'" type="button" :disabled="checkingDuplicates" @click="newEntry">{{ snapshot.phase === 'draft' ? '重新填写' : '新建一笔' }}</button>
      </div>
    </template>
    <p v-if="inputError" class="alert" role="alert">{{ inputError }}</p>
    <RecordingTree :recorded-batch-id="recordedBatchId" />
    <TransactionEditDialog :open="editingConfirmed !== null" :transaction="editingConfirmed?.tx ?? null" :categories="categories" @close="editingConfirmed = null" @saved="onConfirmedPatched" @voided="onConfirmedVoided" />
  </section>
</template>

<style scoped>
.page, .head { display: flex; flex-direction: column; gap: var(--space-3); }
.head { gap: var(--space-1); } .title, h2 { margin: 0; font-size: var(--text-xl); } h2 { font-size: var(--text-lg); }
.head-row, .actions, .date-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.head-row, .date-head { justify-content: space-between; }
.home-chat-link { font-size: var(--text-xs); font-weight: 600; color: var(--color-primary); text-decoration: none; padding: 6px 12px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(165, 180, 252, 0.28); background: rgba(165, 180, 252, 0.1); }
.segmented { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-self: flex-start; padding: var(--space-1); background: var(--color-surface-muted); border-radius: var(--radius-md); gap: var(--space-1); }
.seg-option { position: relative; min-height: var(--size-touch); padding: 0 var(--space-3); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-muted); }
.seg-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg-option.is-active { background: var(--color-primary-soft); color: var(--cosmos-lunar); font-weight: 600; box-shadow: var(--shadow-sm); }
.entry { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); }
.entry[hidden], .ai-entry[hidden] { display: none; }
.core-fields, .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.date-row { display: grid; grid-template-columns: minmax(0, 1fr); }
.sync-btn { min-height: 26px; padding: 2px 10px; border-radius: var(--radius-pill); font-size: var(--text-xs); color: var(--cosmos-ice); background: rgba(165, 180, 252, 0.12); border-color: rgba(199, 231, 255, 0.25); }
.more-fields { border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
.more-fields summary { cursor: pointer; min-height: var(--size-touch); display: flex; align-items: center; font-size: var(--text-sm); }
label { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); min-width: 0; }
input, select { width: 100%; min-height: var(--size-touch); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); min-width: 0; background: var(--color-input-bg); color: var(--color-text); }
.hint { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
button { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); cursor: pointer; font: inherit; font-size: var(--text-sm); }
button.primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
button:disabled { opacity: .55; cursor: default; }
.alert { padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); margin: 0; font-size: var(--text-sm); }
@media (max-width: 767px) { .core-fields, .fields { grid-template-columns: 1fr; } .sticky-actions { position: sticky; bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px)); background: var(--color-modal-bg); padding: var(--space-2); border-top: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); } }
</style>
