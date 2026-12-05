<script setup lang="ts">
import { inject, onBeforeUnmount, ref, watch } from 'vue';
import type { CaptureDraft, CaptureSnapshot } from '@gduf/capture-flow';
import { recognize, recognizeFollowup, uploadCaptureFile, type UploadedCapture } from '../../api/capture';
import { validateAttachment } from '../../utils/attachment';
import CaptureMicrophone from './CaptureMicrophone.vue';

const props = defineProps<{ row?: CaptureSnapshot['records'][number]; disabled: boolean }>();
const emit = defineEmits<{
  drafts: [drafts: CaptureDraft[]];
  working: [working: boolean];
  patch: [id: string, patch: Partial<CaptureDraft>];
}>();

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const text = ref('');
const file = ref<File | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const recordingUrl = ref('');
const microphoneBusy = ref(false);
const loading = ref(false);
const error = ref('');
let active: AbortController | undefined;
let uploaded: UploadedCapture | null = null;

function cancel() { active?.abort(); active = undefined; loading.value = false; }
watch(loading, working => emit('working', working), { flush: 'sync' });
function releaseRecordingUrl() { if (recordingUrl.value) URL.revokeObjectURL(recordingUrl.value); recordingUrl.value = ''; }
onBeforeUnmount(() => { cancel(); releaseRecordingUrl(); });
watch(() => [props.row, props.disabled], cancel, { flush: 'sync' });

function setFile(next: File | null, recorded = false) {
  cancel(); uploaded = null; error.value = ''; releaseRecordingUrl();
  const message = next === null ? null : validateAttachment(next);
  file.value = message === null ? next : null;
  if ((!next || recorded || message !== null) && fileInput.value) fileInput.value.value = '';
  if (message !== null) { error.value = message; return; }
  if (next && recorded) recordingUrl.value = URL.createObjectURL(next);
}
function select(event: Event) { setFile((event.target as HTMLInputElement).files?.[0] ?? null); }

async function run() {
  if (props.disabled || loading.value || microphoneBusy.value || (!file.value && !text.value.trim())) return;
  const controller = new AbortController();
  active = controller;
  loading.value = true;
  error.value = '';
  try {
    if (props.row) {
      const row = props.row;
      const patch = await recognizeFollowup(row.record, text.value.trim(), row.result?.feedback ?? [], controller.signal);
      if (!controller.signal.aborted) { emit('patch', row.record.recordId, patch); text.value = ''; }
    } else {
      if (file.value && !uploaded) {
        const source = await uploadCaptureFile(file.value, controller.signal);
        if (controller.signal.aborted) return;
        uploaded = source;
      }
      const drafts = await recognize(uploaded ?? text.value.trim(), controller.signal);
      if (!controller.signal.aborted) emit('drafts', drafts);
    }
  } catch (cause) {
    if (controller.signal.aborted) return;
    if ((cause as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    if (cause instanceof Error && 'code' in cause && cause.code === 'INVALID_CAPTURE_INPUT' &&
        'field' in cause && cause.field === 'sourceRef') {
      uploaded = null;
    }
    error.value = cause instanceof Error ? cause.message : '识别失败，请重试。';
  } finally {
    if (active === controller) { active = undefined; loading.value = false; }
  }
}
</script>

<template>
  <form class="recognizer-form" @submit.prevent="run">
    <fieldset class="recognizer-set" :disabled="disabled || loading">
      <legend>{{ row ? '识别这笔账的补充说明' : '从文字、图片或语音生成草稿' }}</legend>
      <label v-if="!file" class="field">
        <span>{{ row ? '补充说明' : '记账文字' }}</span>
        <textarea v-model="text" maxlength="4000" :disabled="microphoneBusy"></textarea>
      </label>
      <label v-if="!row" class="field">
        <span>或选择图片/音频文件</span>
        <input id="cap-file" ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,audio/webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg" :disabled="microphoneBusy" @change="select" />
      </label>
      <CaptureMicrophone v-if="!row" :disabled="disabled || loading" @working="microphoneBusy = $event" @recorded="setFile($event, true)" />
      <p v-if="file" class="status-msg" role="status">{{ file.name }}（待识别）</p>
      <audio v-if="recordingUrl" :src="recordingUrl" controls aria-label="试听录音"></audio>
      <div class="actions">
        <button v-if="file" type="button" class="btn" :disabled="microphoneBusy" @click="setFile(null)">移除{{ recordingUrl ? '录音' : '文件' }}</button>
        <button type="submit" class="btn btn-primary" :disabled="microphoneBusy || (!file && !text.trim())">
          {{ loading ? '识别中…' : row ? '更新待确认草稿' : '识别为待确认草稿' }}
        </button>
      </div>
    </fieldset>
    <p v-if="error" class="error-msg" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
.recognizer-form { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
.recognizer-set { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
legend { font-weight: 600; font-size: var(--text-base); margin-bottom: var(--space-1); }
.field { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); min-width: 0; }
textarea, input[type="file"] { max-width: 100%; min-width: 0; font-family: inherit; font-size: var(--text-base); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); }
textarea { min-height: 4.5rem; resize: vertical; }
audio { max-width: 100%; }
.status-msg { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); overflow-wrap: anywhere; }
.error-msg { margin: 0; font-size: var(--text-sm); color: var(--color-danger); }
.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.btn-primary { background: var(--color-primary); color: var(--color-primary-contrast); border-color: var(--color-primary); font-weight: 600; }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
</style>
