<script setup lang="ts">
import { ref, watch } from 'vue';
import { getAccessToken } from '../api/access-token';
import { getTransactionReceipt } from '../api';

const props = defineProps<{ transactionId: string; hasReceipt: boolean }>();
const source = ref('');
const failed = ref(false);
const viewer = ref<HTMLDialogElement | null>(null);
const zoom = ref(100);

watch(() => [props.transactionId, props.hasReceipt, getAccessToken()] as const, async ([id, hasReceipt], _previous, onCleanup) => {
  source.value = '';
  failed.value = !hasReceipt;
  if (!hasReceipt) return;
  const abort = new AbortController();
  let objectUrl = '';
  onCleanup(() => {
    abort.abort();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
  try {
    const image = await getTransactionReceipt(id, abort.signal);
    if (abort.signal.aborted) return;
    objectUrl = URL.createObjectURL(image);
    source.value = objectUrl;
  } catch {
    if (!abort.signal.aborted) failed.value = true;
  }
}, { immediate: true });

function openViewer(): void {
  zoom.value = 100;
  viewer.value?.showModal();
}
</script>

<template>
  <section class="receipt">
    <p v-if="failed" role="status">原始小票不可用</p>
    <p v-else-if="!source" role="status">正在加载原始小票…</p>
    <template v-else>
      <button type="button" class="preview" aria-label="打开原始小票" @click="openViewer">
        <img :src="source" alt="原始小票预览" @error="failed = true" />
        <span>打开原图</span>
      </button>
      <dialog ref="viewer" class="viewer" aria-label="原始小票">
        <div class="viewer-controls">
          <button type="button" @click="viewer?.close()">关闭</button>
          <button type="button" :disabled="zoom <= 100" @click="zoom -= 50">缩小</button>
          <button type="button" :disabled="zoom >= 300" @click="zoom += 50">放大</button>
          <output aria-label="缩放比例">{{ zoom }}%</output>
        </div>
        <div class="viewer-content" tabindex="0" aria-label="小票预览区域">
          <img :src="source" alt="原始小票" :style="{ width: zoom + '%' }" />
        </div>
      </dialog>
    </template>
  </section>
</template>

<style scoped>
.receipt { padding: 0 var(--space-4) var(--space-3); }
.receipt p { margin: 0; color: var(--color-text-muted); }
.preview { display: grid; justify-items: start; gap: var(--space-2); text-align: start; }
.preview img { max-width: min(100%, 18rem); max-height: 12rem; object-fit: contain; }
button { padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface); color: inherit; font: inherit; cursor: pointer; }
.viewer { width: min(48rem, calc(100% - 2rem)); box-sizing: border-box; border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: inherit; padding: var(--space-3); }
.viewer::backdrop { background: rgb(0 0 0 / 55%); }
.viewer-controls { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); padding-bottom: var(--space-2); }
.viewer-content { max-height: 68vh; overflow: auto; }
.viewer-content img { display: block; max-width: none; height: auto; }
</style>
