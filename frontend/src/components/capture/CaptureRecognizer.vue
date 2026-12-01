<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import type { CaptureDraft, CaptureSnapshot } from '@gduf/capture-flow';
import { recognize, recognizeFollowup, uploadCaptureFile, type UploadedCapture } from '../../api/capture';
import CaptureMicrophone from './CaptureMicrophone.vue';

const props = defineProps<{ row?: CaptureSnapshot['records'][number]; disabled: boolean }>();
const emit = defineEmits<{
  drafts: [drafts: CaptureDraft[]];
  working: [working: boolean];
  patch: [id: string, patch: Partial<CaptureDraft>];
}>();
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
function releaseRecordingUrl() {
  if (recordingUrl.value) URL.revokeObjectURL(recordingUrl.value);
  recordingUrl.value = '';
}
onBeforeUnmount(() => { cancel(); releaseRecordingUrl(); });
watch(() => [props.row, props.disabled], cancel, { flush: 'sync' });
function setFile(next: File | null, recorded = false) {
  cancel();
  uploaded = null;
  error.value = '';
  releaseRecordingUrl();
  file.value = next;
  if ((!next || recorded) && fileInput.value) fileInput.value.value = '';
  if (next && recorded) recordingUrl.value = URL.createObjectURL(next);
}
function select(event: Event) {
  setFile((event.target as HTMLInputElement).files?.[0] ?? null);
}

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
  <form @submit.prevent="run">
    <fieldset :disabled="disabled || loading">
      <legend>{{ row ? '识别这笔账的补充说明' : '从文字、图片或语音生成草稿' }}</legend>
      <label v-if="!file">{{ row ? '补充说明' : '记账文字' }}<textarea v-model="text" maxlength="4000" :disabled="microphoneBusy" /></label>
      <label v-if="!row">或选择文件<input id="cap-file" ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,audio/webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg" :disabled="microphoneBusy" @change="select" /></label>
      <CaptureMicrophone v-if="!row" :disabled="disabled || loading" @working="microphoneBusy = $event" @recorded="setFile($event, true)" />
      <p v-if="file" role="status">{{ file.name }}（待识别）</p>
      <audio v-if="recordingUrl" :src="recordingUrl" controls aria-label="试听录音"></audio>
      <div class="actions">
        <button v-if="file" type="button" :disabled="microphoneBusy" @click="setFile(null)">移除{{ recordingUrl ? '录音' : '文件' }}</button>
        <button type="submit" :disabled="microphoneBusy || (!file && !text.trim())">{{ loading ? '识别中…' : row ? '更新待确认草稿' : '识别为待确认草稿' }}</button>
      </div>
    </fieldset>
    <p v-if="error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
fieldset, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); min-width: 0; }
fieldset label, audio, input, textarea { max-width: 100%; }
fieldset label { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
fieldset p { margin: 0; overflow-wrap: anywhere; }
</style>
