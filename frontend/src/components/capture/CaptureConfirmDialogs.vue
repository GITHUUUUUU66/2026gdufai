<script setup lang="ts">
import { inject, nextTick, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import { fmtDateTime } from '../../utils/datetime';
import { formatCents } from '../../utils/money';

interface DuplicateNotice {
  match: { merchant: string | null; occurredAt: string; amountCents: number } | null;
}

const props = defineProps<{
  retrying: boolean;
  busy: boolean;
  duplicateNotice: DuplicateNotice | null;
  discardRequested: boolean;
  discardAcknowledged: boolean;
}>();

const emit = defineEmits<{
  'update:discardRequested': [value: boolean];
  'update:discardAcknowledged': [value: boolean];
  discardRetry: [];
  clearDuplicate: [];
  confirmDuplicate: [];
}>();

type DialogElement = HTMLDialogElement & { showModal?: () => void; close?: () => void; props?: { open?: unknown } };
const router = inject(routerKey, null);
const dupDialog = ref<DialogElement | null>(null);
const isDialogOpen = (el: DialogElement) => Boolean(el.open || el.props?.open);

watch(
  () => props.duplicateNotice,
  async (notice) => {
    await nextTick();
    const el = dupDialog.value;
    if (!el) return;
    if (notice && !isDialogOpen(el)) {
      if (typeof el.showModal === 'function') {
        try { el.showModal(); } catch { el.setAttribute?.('open', ''); }
      } else { el.setAttribute?.('open', ''); }
    } else if (!notice && isDialogOpen(el)) {
      if (typeof el.close === 'function') {
        try { el.close(); } catch { el.removeAttribute?.('open'); }
      } else { el.removeAttribute?.('open'); }
    }
  },
  { immediate: true },
);
</script>

<template>
  <div v-if="retrying" class="retry-card" role="alert">
    <strong>服务端可能已入库，请先到账单一览核对。</strong>
    <a href="/transactions" class="tx-link" @click.prevent="router?.push('/transactions')">查看账单一览</a>
    <p class="retry-note">放弃仅清除本地草稿，不会撤销服务端账单；再次录入前请核对，避免重复记账。</p>
    <button v-if="!discardRequested" type="button" class="btn" @click="emit('update:discardRequested', true)">
      放弃本地草稿
    </button>
    <div v-else class="discard-confirm">
      <label class="confirm-check">
        <input
          id="cap-discard-confirm"
          type="checkbox"
          :checked="discardAcknowledged"
          @change="emit('update:discardAcknowledged', ($event.target as HTMLInputElement).checked)"
        />
        <span>我已了解可能已入库，确认只放弃本地草稿。</span>
      </label>
      <div class="actions">
        <button type="button" class="btn btn-danger" :disabled="!discardAcknowledged || busy" @click="emit('discardRetry')">
          确认放弃本地草稿
        </button>
        <button
          type="button"
          class="btn"
          @click="emit('update:discardRequested', false); emit('update:discardAcknowledged', false)"
        >
          继续保留
        </button>
      </div>
    </div>
  </div>

  <dialog
    v-if="duplicateNotice"
    ref="dupDialog"
    class="dup-dialog"
    role="dialog"
    aria-modal="true"
    @close="emit('clearDuplicate')"
  >
    <p v-if="duplicateNotice.match" class="dup-msg" role="alert">
      其中一笔可能已入账：{{ duplicateNotice.match.merchant }} · {{ fmtDateTime(duplicateNotice.match.occurredAt) }} ·
      {{ formatCents(duplicateNotice.match.amountCents) }}。请核对后再提交。
    </p>
    <p v-else class="dup-msg" role="alert">暂时无法核对重复账单。请先检查账单列表，或返回草稿重新检查。</p>
    <div class="actions">
      <button type="button" class="btn" @click="emit('clearDuplicate')">返回核对</button>
      <button type="button" class="btn btn-warning" @click="emit('confirmDuplicate')">仍然提交</button>
    </div>
  </dialog>
</template>

<style scoped>
.retry-card { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-4); border-radius: var(--radius-lg); background: var(--color-danger-bg); color: var(--color-danger); border: var(--border-width) solid var(--color-danger); }
.retry-note { margin: 0; font-size: var(--text-sm); }
.tx-link { align-self: flex-start; color: inherit; font-weight: 600; font-size: var(--text-sm); }
.discard-confirm { display: flex; flex-direction: column; gap: var(--space-2); }
.confirm-check { display: flex; align-items: center; gap: var(--space-2); min-height: var(--size-touch); font-size: var(--text-sm); }
.confirm-check input { width: 1.25rem; height: 1.25rem; flex: none; }
.dup-dialog { margin: auto; width: min(92vw, 30rem); max-height: calc(100dvh - 2rem); overflow-y: auto; padding: var(--space-4); border-radius: var(--radius-xl); border: var(--border-width) solid var(--color-warning); background: var(--color-modal-bg); backdrop-filter: blur(20px); color: var(--color-text); box-shadow: var(--shadow-md); }
.dup-dialog::backdrop { background: var(--color-modal-backdrop); }
.dup-msg { margin: 0 0 var(--space-3); color: var(--color-warning); font-size: var(--text-sm); }
.actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.btn-danger { color: var(--color-danger); border-color: var(--color-danger); }
.btn-warning { background: var(--color-warning); color: var(--color-primary-contrast); border-color: var(--color-warning); font-weight: 600; }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
</style>
