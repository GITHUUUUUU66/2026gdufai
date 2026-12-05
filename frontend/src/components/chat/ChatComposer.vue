<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import CaptureMicrophone from '../capture/CaptureMicrophone.vue';
import { validateAttachment } from '../../utils/attachment';

const props = withDefaults(defineProps<{
  modelValue: string;
  busy: boolean;
  inputId?: string;
  placeholder?: string;
  compact?: boolean;
}>(), {
  inputId: 'assistant-input',
  placeholder: '给其喵发消息…',
  compact: false,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  submit: [];
  submitAttachment: [file: File, caption: string];
  abort: [];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const selectedFile = ref<File | null>(null);
const attachError = ref('');
const previewUrl = ref('');
const micBusy = ref(false);
const composing = ref(false);
const micOpen = ref(false);

function revokePreview(): void {
  if (previewUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(previewUrl.value);
  }
  previewUrl.value = '';
}
onBeforeUnmount(() => revokePreview());

function attachFile(file: File | null): void {
  revokePreview();
  const error = file === null ? null : validateAttachment(file);
  if (error !== null) {
    selectedFile.value = null;
    if (fileInput.value) fileInput.value.value = '';
    attachError.value = error;
    return;
  }
  selectedFile.value = file;
  attachError.value = '';
  if (!file && fileInput.value) fileInput.value.value = '';
  if (file && file.type.startsWith('image/') && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    previewUrl.value = URL.createObjectURL(file);
  }
}

function onFileChange(ev: Event): void {
  attachFile((ev.target as HTMLInputElement).files?.[0] ?? null);
}

function onRecorded(file: File): void {
  micOpen.value = false;
  const error = validateAttachment(file);
  if (error !== null) { attachFile(null); attachError.value = error; return; }
  attachError.value = '';
  emit('submitAttachment', file, props.modelValue);
  if (props.modelValue.trim()) emit('update:modelValue', '');
}

function onSubmit(): void {
  if (props.busy) { emit('abort'); return; }
  if (micBusy.value) return;
  if (selectedFile.value) {
    const f = selectedFile.value;
    const caption = props.modelValue;
    attachFile(null);
    emit('update:modelValue', '');
    emit('submitAttachment', f, caption);
    return;
  }
  if (!props.modelValue.trim()) return;
  emit('submit');
}

function onKeydown(ev: KeyboardEvent): void {
  if (ev.isComposing || composing.value) return;
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    onSubmit();
  }
}
</script>

<template>
  <form class="chat-composer" :class="{ 'is-compact': compact }" @submit.prevent="onSubmit">
    <div v-if="selectedFile" class="attach-bar">
      <img v-if="previewUrl" :src="previewUrl" alt="待发送小票预览" class="attach-thumb" />
      <span class="attach-name">{{ selectedFile.name }}</span>
      <button type="button" class="attach-rm" aria-label="移除附件" @click="attachFile(null)">×</button>
    </div>

    <div v-if="micOpen" class="mic-tray">
      <CaptureMicrophone :disabled="busy" @working="micBusy = $event" @recorded="onRecorded" />
    </div>

    <p v-if="attachError" class="attach-error" role="alert">{{ attachError }}</p>

    <div class="composer-row">
      <input
        ref="fileInput"
        type="file"
        class="sr-only"
        :aria-label="compact ? '悬浮窗上传图片或音频' : '上传图片或音频文件'"
        accept="image/jpeg,image/png,image/webp,audio/wav,audio/webm,audio/mpeg,audio/mp4,audio/ogg"
        :disabled="busy || micBusy"
        @change="onFileChange"
      />
      <button type="button" class="icon-btn" title="上传小票图片或音频" aria-label="上传图片或音频文件" :disabled="busy || micBusy" @click="fileInput?.click()">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" stroke-linecap="round" />
        </svg>
      </button>

      <label class="sr-only" :for="inputId">输入问题或记账描述</label>
      <textarea
        :id="inputId"
        :value="modelValue"
        rows="1"
        maxlength="400"
        :placeholder="placeholder"
        :disabled="busy"
        @compositionstart="composing = true"
        @compositionend="composing = false; emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
        @keydown="onKeydown"
      ></textarea>

      <button type="button" class="icon-btn" :class="{ 'is-active': micOpen }" title="语音输入记账" aria-label="语音输入记账" :aria-expanded="micOpen" :disabled="busy" @click="micOpen = !micOpen">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8" stroke-linecap="round" />
        </svg>
      </button>

      <button v-if="busy" type="button" class="send-circle is-stop" aria-label="停止生成" title="停止生成" @click="emit('abort')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      </button>
      <button v-else type="button" class="send-circle" aria-label="发送消息" :disabled="micBusy || (!selectedFile && !modelValue.trim())" @click="onSubmit">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <path d="M12 19V5M6 11l6-6 6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  </form>
</template>

<style scoped>
.chat-composer { display: flex; flex-direction: column; gap: var(--space-2); padding: 10px 12px; border-radius: 26px; background: rgba(13, 10, 28, 0.88); border: var(--border-width) solid rgba(244, 242, 255, 0.16); backdrop-filter: blur(20px); box-shadow: 0 12px 36px rgba(3, 2, 10, 0.55), inset 0 1px 0 rgba(244, 242, 255, 0.1); }
.chat-composer.is-compact { padding: 8px 10px; border-radius: 20px; }
.attach-bar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: var(--radius-md); background: rgba(165, 180, 252, 0.1); font-size: var(--text-xs); color: var(--cosmos-lunar); }
.attach-thumb { width: 32px; height: 32px; border-radius: var(--radius-sm); object-fit: cover; }
.attach-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.attach-rm { width: 24px; height: 24px; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.12); color: inherit; cursor: pointer; }
.mic-tray { padding: 4px 6px; border-radius: var(--radius-md); background: rgba(255, 255, 255, 0.04); }
.attach-error { margin: 0; font-size: var(--text-xs); color: var(--color-danger); }
.composer-row { display: flex; align-items: flex-end; gap: 8px; }
textarea { flex: 1; min-width: 0; min-height: 36px; max-height: 132px; padding: 7px 4px; border: 0; background: transparent; color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); line-height: 1.5; resize: none; outline: none; }
textarea::placeholder { color: var(--cosmos-slate); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.icon-btn { flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%; border: var(--border-width) solid transparent; background: rgba(255, 255, 255, 0.05); color: var(--cosmos-slate); display: grid; place-items: center; cursor: pointer; }
.icon-btn:hover, .icon-btn.is-active { color: var(--cosmos-lunar); border-color: rgba(165, 180, 252, 0.35); background: rgba(165, 180, 252, 0.14); }
.send-circle { flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--cta-night); color: var(--cosmos-mid); display: grid; place-items: center; cursor: pointer; }
.icon-btn svg, .send-circle svg { pointer-events: none; }
.send-circle.is-stop { background: rgba(243, 163, 163, 0.22); color: var(--color-danger); border: var(--border-width) solid rgba(243, 163, 163, 0.45); }
.send-circle:disabled, .icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }
@media (max-width: 767px) {
  .composer-row { gap: 6px; }
  .icon-btn, .send-circle { width: var(--size-touch); height: var(--size-touch); }
  textarea { min-height: var(--size-touch); padding: 11px 4px; }
}
</style>
