<script setup lang="ts">
import { ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import { createMockAttachmentDraft } from '../../utils/local-capture-parser';
import { validateAttachment } from '../../utils/attachment';
import CaptureMicrophone from './CaptureMicrophone.vue';

defineProps<{ disabled?: boolean }>();
const emit = defineEmits<{ drafts: [drafts: CaptureDraft[]] }>();

const fileInput = ref<HTMLInputElement | null>(null);
const selected = ref<File | null>(null);
const micBusy = ref(false);
const error = ref('');

function choose(file: File | null): void {
  const message = file === null ? null : validateAttachment(file);
  selected.value = message === null ? file : null;
  error.value = message ?? '';
}

function selectFiles(event: Event): void {
  const input = event.target as HTMLInputElement;
  choose(input.files?.[0] ?? null);
  if (selected.value === null) input.value = '';
}

function onRecorded(file: File): void {
  choose(file);
}

function generateMockDraft(): void {
  if (!selected.value || micBusy.value) return;
  emit('drafts', [createMockAttachmentDraft(selected.value)]);
  selected.value = null;
  if (fileInput.value) fileInput.value.value = '';
  error.value = '';
}
</script>

<template>
  <section class="attachment-entry" aria-labelledby="attachment-title">
    <h2 id="attachment-title">图片 / 语音记账（演示解析）</h2>
    <label for="cap-file">选择图片或语音文件</label>
    <input id="cap-file" ref="fileInput" type="file" accept="image/*,audio/*" :disabled="disabled || micBusy" @change="selectFiles" />
    <CaptureMicrophone :disabled="Boolean(disabled)" @working="micBusy = $event" @recorded="onRecorded" />
    <p v-if="selected" role="status">已选择：{{ selected.name }}（点击下方生成可编辑草稿）</p>
    <p v-if="error" class="error-msg" role="alert">{{ error }}</p>
    <button type="button" class="btn-primary" :disabled="!selected || micBusy || disabled" @click="generateMockDraft">解析为待确认草稿</button>
  </section>
</template>

<style scoped>
.attachment-entry { padding: var(--space-4); background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); display: flex; flex-direction: column; gap: var(--space-3); }
h2 { margin: 0; font-size: var(--text-lg); }
label { font-size: var(--text-sm); }
input { max-width: 100%; min-width: 0; min-height: var(--size-touch); padding: var(--space-2); font-size: var(--text-base); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-input-bg); color: var(--color-text); }
p { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); overflow-wrap: anywhere; }
.error-msg { color: var(--color-danger); }
.btn-primary { align-self: flex-start; min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: 0; border-radius: var(--radius-md); background: var(--color-primary); color: var(--color-primary-contrast); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
.btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
</style>
