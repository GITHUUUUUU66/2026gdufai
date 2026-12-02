<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import { useCaptureFlow } from '../composables/useCaptureFlow';
import { isMockEnabled } from '../api/request';
import { parseDateTime } from '../utils/datetime';
import { yuanToCents, centsToYuanNumber } from '../utils/money';
import CaptureDraftCard from '../components/capture/CaptureDraftCard.vue';
import CaptureRecognizer from '../components/capture/CaptureRecognizer.vue';
import CaptureAttachmentEntry from '../components/capture/CaptureAttachmentEntry.vue';
import CaptureConfirmDialogs from '../components/capture/CaptureConfirmDialogs.vue';
import RecordingTree from '../components/capture/RecordingTree.vue';
import { usePossibleDuplicateReview } from '../components/capture/possibleDuplicate';

const { snapshot, inputError, canPrepare, prepare, update, confirm, discard } = useCaptureFlow();
const { checkingDuplicates, duplicateNotice, reviewThenConfirm } = usePossibleDuplicateReview(snapshot, confirm);
const showEntry = ref(snapshot.value.phase === 'empty');
const entryMode = ref<'manual' | 'ai'>('manual');
const rawText = ref('');
const amountInput = ref('');
const merchantInput = ref('');
const occurredAtInput = ref('');
const direction = ref<CaptureDraft['direction']>(null);
const formError = ref<string | null>(null);
const invalidRows = ref<Record<string, string>>({});
const activeFollowupId = ref<string | null>(null);
const recognizingFollowup = computed(() => activeFollowupId.value !== null);
const discardRequested = ref(false);
const discardAcknowledged = ref(false);
const busy = computed(() => snapshot.value.phase === 'submitting');
const retrying = computed(() => snapshot.value.phase === 'retry');
const pendingCount = computed(() => snapshot.value.records.filter(row => !row.result || row.result.status === 'pending_followup').length);
const recordedBatchId = computed(() => {
  const { phase, batchId, records } = snapshot.value;
  if (phase !== 'complete' && phase !== 'pending_followup') return null;
  return records.some(row => row.result?.status === 'confirmed' || row.result?.status === 'duplicate') ? batchId : null;
});
const isMock = isMockEnabled();
watch(() => snapshot.value.phase, () => { discardRequested.value = false; discardAcknowledged.value = false; });

function prepareManual(): void {
  formError.value = null;
  const rawAmount = amountInput.value.trim();
  if (!rawText.value.trim()) { formError.value = '请填写原始文本。'; return; }
  if (rawAmount && !/^\d+(?:\.\d{1,2})?$/.test(rawAmount)) { formError.value = '金额请填写最多两位小数的元数值，未知时留空。'; return; }
  const cents = yuanToCents(rawAmount);
  if (rawAmount && (cents === null || !Number.isSafeInteger(cents))) { formError.value = '金额超出可处理范围，请核对。'; return; }
  const time = parseDateTime(occurredAtInput.value);
  if (time.error) { formError.value = time.error; return; }
  acceptDrafts([{
    amount: centsToYuanNumber(cents), merchant: merchantInput.value.trim() || null,
    occurredAt: time.value, direction: direction.value, confidence: null,
    rawText: rawText.value, modality: 'text', sourceRef: null,
  }]);
}
function acceptDrafts(drafts: CaptureDraft[]): void {
  if (prepare(drafts)) { invalidRows.value = {}; showEntry.value = false; }
}
function prepareSamples(): void {
  const common = { merchant: null, direction: 'expense' as const, confidence: null, modality: 'text' as const, sourceRef: null };
  acceptDrafts([
    { ...common, rawText: '虚构示例：午饭 24.5 元', amount: 24.5, occurredAt: '2026-11-16T12:00:00+08:00' },
    { ...common, rawText: '虚构示例：咖啡，金额待补', amount: null, occurredAt: '2026-11-16T15:00:00+08:00' },
  ]);
}
function setFollowupWorking(recordId: string, working: boolean): void {
  if (working) activeFollowupId.value = recordId;
  else if (activeFollowupId.value === recordId) activeFollowupId.value = null;
}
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
  if (phase !== 'empty' && phase !== 'draft' && phase !== 'complete') return;
  if (phase !== 'empty' && !discard()) return;
  showEntry.value = true;
  rawText.value = ''; amountInput.value = ''; merchantInput.value = ''; occurredAtInput.value = ''; direction.value = null;
  formError.value = null; invalidRows.value = {}; discardRequested.value = false; discardAcknowledged.value = false;
}
function discardRetry(): void {
  if (retrying.value && !busy.value && discardAcknowledged.value && discard()) newEntry();
}
defineExpose({ acceptDrafts });
</script>

<template>
  <section class="page">
    <div class="head">
      <h1 class="title">智能记账 · 先核对，再提交</h1>
      <p class="hint">{{ isMock ? '演示模式：使用模拟接口，数据仅保存在本次页面会话中。' : '真实模式：核对后提交到记账服务。' }}</p>
    </div>
    <p v-if="!canPrepare" class="alert" role="alert">真实记账尚未接入登录会话，暂不能提交。</p>
    <template v-if="showEntry">
      <div class="segmented" role="radiogroup" aria-label="录入方式">
        <label class="seg-option" :class="{ 'is-active': entryMode === 'manual' }">
          <input type="radio" name="cap-entry-mode" value="manual" :checked="entryMode === 'manual'" @change="entryMode = 'manual'" />
          <span>文字草稿</span>
        </label>
        <label class="seg-option" :class="{ 'is-active': entryMode === 'ai' }">
          <input type="radio" name="cap-entry-mode" value="ai" :checked="entryMode === 'ai'" @change="entryMode = 'ai'" />
          <span>语音 / 图片识别</span>
        </label>
      </div>
      <form class="entry" :hidden="entryMode !== 'manual'" @submit.prevent="prepareManual">
        <h2>准备文字草稿</h2>
        <div class="core-fields">
          <label for="cap-raw">原始文本<input id="cap-raw" v-model="rawText" placeholder="例如：午饭麻辣烫 24.5 元" /></label>
          <label for="cap-amount">金额（元，未知留空）<input id="cap-amount" v-model="amountInput" inputmode="decimal" placeholder="24.50" /></label>
        </div>
        <details class="more-fields">
          <summary>更多选项（方向 / 商户 / 时间）</summary>
          <div class="fields">
            <label for="cap-dir">收支方向<select id="cap-dir" v-model="direction"><option :value="null">未知</option><option value="expense">支出</option><option value="income">收入</option></select></label>
            <label for="cap-merchant">商户（未知留空）<input id="cap-merchant" v-model="merchantInput" /></label>
            <label for="cap-time">发生时间（北京时间，未知留空）<input id="cap-time" v-model="occurredAtInput" type="datetime-local" /></label>
          </div>
        </details>
        <p v-if="formError" class="alert" role="alert">{{ formError }}</p>
        <div class="actions"><button type="submit" class="primary" :disabled="!canPrepare">生成待确认草稿</button><button type="button" :disabled="!canPrepare" @click="prepareSamples">载入两条虚构示例</button></div>
      </form>
      <div class="ai-entry" :hidden="entryMode !== 'ai'">
        <CaptureAttachmentEntry v-if="isMock" />
        <CaptureRecognizer v-else :disabled="!canPrepare" @drafts="acceptDrafts" />
      </div>
    </template>
    <template v-else>
      <p v-if="snapshot.phase === 'draft'" class="hint">请核对以下 {{ snapshot.records.length }} 条草稿。点击确认之前不会提交。</p>
      <p v-if="snapshot.phase === 'pending_followup'" class="hint">请补充对应记录；已完成的记录不会重复提交。</p>
      <template v-for="(row, index) in snapshot.records" :key="row.record.recordId">
        <CaptureDraftCard :row="row" :index="index" :locked="busy || retrying || checkingDuplicates || recognizingFollowup" @change="edit" />
        <CaptureRecognizer v-if="!isMock && snapshot.phase === 'pending_followup' && row.result?.status === 'pending_followup'" :row="row" :disabled="!canPrepare || checkingDuplicates || (recognizingFollowup && activeFollowupId !== row.record.recordId)"
          @working="setFollowupWorking(row.record.recordId, $event)" @patch="update" />
      </template>
      <div v-if="snapshot.error" class="alert" role="alert">{{ snapshot.error }}。可修正访问令牌后重试原提交；原草稿暂不能修改。</div>
      <CaptureConfirmDialogs :retrying="retrying" :busy="busy" :duplicate-notice="duplicateNotice" v-model:discard-requested="discardRequested" v-model:discard-acknowledged="discardAcknowledged"
        @discard-retry="discardRetry" @clear-duplicate="duplicateNotice = null" @confirm-duplicate="confirmDrafts(true)" />
      <div class="actions sticky-actions">
        <button v-if="snapshot.phase !== 'complete' && !duplicateNotice" class="primary" type="button" :disabled="busy || checkingDuplicates || recognizingFollowup || !canPrepare || Object.keys(invalidRows).length > 0" @click="confirmDrafts()">
          {{ busy ? '提交中…' : checkingDuplicates ? '核对账单中…' : recognizingFollowup ? '等待识别补充说明…' : retrying ? '重试原提交' : snapshot.phase === 'pending_followup' ? `确认补充并重发 ${pendingCount} 条` : `确认并提交 ${pendingCount} 条` }}
        </button>
        <button v-if="snapshot.phase === 'complete' || snapshot.phase === 'draft'" type="button" :disabled="checkingDuplicates" @click="newEntry">{{ snapshot.phase === 'draft' ? '重新填写' : '新建一笔' }}</button>
      </div>
    </template>
    <p v-if="inputError" class="alert" role="alert">{{ inputError }}</p>
    <RecordingTree :recorded-batch-id="recordedBatchId" />
  </section>
</template>

<style scoped>
.page, .head { display: flex; flex-direction: column; gap: var(--space-3); }
.head { gap: var(--space-1); }
.title { margin: 0; font-size: var(--text-xl); }
h2 { margin: 0; font-size: var(--text-lg); }
.segmented { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-self: flex-start; padding: var(--space-1); background: var(--color-surface-muted); border-radius: var(--radius-md); gap: var(--space-1); }
.seg-option { position: relative; min-height: var(--size-touch); padding: 0 var(--space-3); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-muted); }
.seg-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg-option.is-active { background: var(--color-surface); color: var(--color-text); font-weight: 600; box-shadow: var(--shadow-sm); }
.entry { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); }
.entry[hidden], .ai-entry[hidden] { display: none; }
.core-fields, .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.more-fields { border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
.more-fields summary { cursor: pointer; min-height: var(--size-touch); display: flex; align-items: center; font-size: var(--text-sm); }
label { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); }
input, select { min-height: var(--size-touch); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); min-width: 0; background: var(--color-surface); }
.hint { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
button { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); cursor: pointer; font: inherit; font-size: var(--text-sm); }
button.primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
button:disabled { opacity: .55; cursor: default; }
.alert { padding: var(--space-3); border-radius: var(--radius-md); background: var(--color-danger-bg); color: var(--color-danger); margin: 0; font-size: var(--text-sm); }
@media (max-width: 767px) { .core-fields, .fields { grid-template-columns: 1fr; } .sticky-actions { position: sticky; bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px)); background: var(--color-surface); padding: var(--space-2); border-top: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); } }
</style>
