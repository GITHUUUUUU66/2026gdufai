<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { QUICK_PROMPTS, useAssistantChat } from '../composables/useAssistantChat';
import ChatComposer from './chat/ChatComposer.vue';
import ChatMessageStream from './chat/ChatMessageStream.vue';

withDefaults(defineProps<{ hidden?: boolean }>(), { hidden: false });

const chat = useAssistantChat();
const open = ref(false);
const expanded = ref(false);
const streamRef = ref<{ captureScroll: () => void; restoreScroll: (hasNew: boolean) => Promise<void> } | null>(null);
const countAtClose = ref(0);
const userCount = computed(() => Math.max(0, chat.messages.value.length - 1));

function openWindow(): void {
  open.value = true;
  void streamRef.value?.restoreScroll(chat.messages.value.length > countAtClose.value);
}

function closeWindow(): void {
  countAtClose.value = chat.messages.value.length;
  streamRef.value?.captureScroll();
  open.value = false;
}

function onKeydown(ev: KeyboardEvent): void { if (ev.key === 'Escape' && open.value) closeWindow(); }
function onSend(preset?: string): void { void chat.send(preset); }
function onSendAttachment(file: File, caption: string): void { void chat.sendAttachment(file, caption); }

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <button
    v-if="!hidden && !open"
    type="button"
    class="float-trigger"
    aria-label="打开 AI 对话悬浮窗口"
    :aria-expanded="false"
    aria-controls="assistant-float-dialog"
    @click="openWindow"
  >
    <span class="trigger-dot" aria-hidden="true"></span>
    <span>AI 对话</span>
    <span v-if="userCount > 0" class="trigger-count">{{ userCount }}</span>
  </button>

  <section
    v-if="!hidden"
    id="assistant-float-dialog"
    class="float-window"
    :class="{ 'is-expanded': expanded }"
    :hidden="!open"
    role="dialog"
    aria-label="AI 助手独立悬浮窗口"
  >
    <header class="win-head">
      <div class="win-title-wrap">
        <span class="trigger-dot" aria-hidden="true"></span>
        <strong>问问 AI</strong>
        <span class="win-mode">{{ chat.isMock ? '演示查账' : 'AI 对话' }}</span>
      </div>
      <div class="win-actions">
        <button type="button" class="win-btn" @click="expanded = !expanded">{{ expanded ? '收窄' : '展开' }}</button>
        <button type="button" class="win-btn" @click="chat.reset()">清空</button>
        <button type="button" class="win-btn" @click="closeWindow">收起</button>
      </div>
    </header>

    <div v-if="!chat.isMock" class="win-segmented" role="radiogroup" aria-label="悬浮对话模式">
      <label class="win-seg" :class="{ 'is-active': chat.mode.value === 'query' }">
        <input type="radio" name="assistant-float-mode" value="query" :checked="chat.mode.value === 'query'" @change="chat.mode.value = 'query'" />
        <span>查账问答</span>
      </label>
      <label class="win-seg" :class="{ 'is-active': chat.mode.value === 'capture' }">
        <input type="radio" name="assistant-float-mode" value="capture" :checked="chat.mode.value === 'capture'" @change="chat.mode.value = 'capture'" />
        <span>识别记账</span>
      </label>
    </div>

    <div v-if="userCount === 0" class="win-chips" aria-label="悬浮快捷问句">
      <button v-for="q in QUICK_PROMPTS" :key="q" type="button" class="win-chip" :disabled="chat.busy.value" @click="onSend(q)">{{ q }}</button>
    </div>

    <ChatMessageStream ref="streamRef" :messages="chat.messages.value" :busy="chat.busy.value" compact />

    <ChatComposer
      v-model="chat.input.value"
      input-id="assistant-float-input"
      :busy="chat.busy.value"
      compact
      :placeholder="chat.isMock ? '问账单或记一笔…' : chat.mode.value === 'capture' ? '如：午饭 24.5 元' : '提问或传小票…'"
      @submit="onSend()"
      @submit-attachment="onSendAttachment"
      @abort="chat.abort()"
    />
  </section>
</template>

<style scoped>
.float-trigger { position: fixed; right: var(--space-5); bottom: var(--space-5); z-index: 30; display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border-radius: var(--radius-pill); border: var(--border-width) solid rgba(199, 231, 255, 0.28); background: rgba(7, 5, 16, 0.88); backdrop-filter: blur(var(--cosmos-glass-blur)); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), var(--glow-violet), var(--shadow-md); }
.trigger-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--cosmos-ice); box-shadow: 0 0 10px var(--cosmos-ice); flex-shrink: 0; }
.trigger-count { padding: 1px 7px; border-radius: var(--radius-pill); background: rgba(165, 180, 252, 0.22); color: var(--cosmos-ice); font-size: var(--text-xs); font-family: var(--font-mono); }
.float-window { position: fixed; right: var(--space-5); bottom: var(--space-5); z-index: 30; width: min(25rem, calc(100vw - 24px)); height: min(36rem, calc(100dvh - 5.5rem)); display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); border-radius: var(--radius-xl); border: var(--border-width) solid rgba(199, 231, 255, 0.22); background: var(--color-modal-bg); backdrop-filter: blur(20px); box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), var(--shadow-md); color: var(--cosmos-lunar); }
.float-window[hidden] { display: none; }
.float-window.is-expanded { width: min(34rem, calc(100vw - 24px)); height: min(44rem, calc(100dvh - 4rem)); }
.win-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); padding-bottom: var(--space-2); border-bottom: var(--border-width) solid var(--color-border); }
.win-title-wrap, .win-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.win-mode { font-size: var(--text-xs); color: var(--cosmos-slate); }
.win-btn { min-height: 30px; padding: 3px 9px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(244, 242, 255, 0.14); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); text-decoration: none; display: inline-flex; align-items: center; cursor: pointer; }
.win-segmented { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; padding: 3px; border-radius: var(--radius-md); background: var(--color-surface-muted); }
.win-seg { position: relative; min-height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-xs); color: var(--cosmos-slate); cursor: pointer; }
.win-seg input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.win-seg.is-active { background: rgba(165, 180, 252, 0.22); color: var(--cosmos-lunar); font-weight: 600; }
.win-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.win-chip { min-height: 30px; padding: 2px 10px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--color-border); background: var(--cosmos-glass-fill); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
@media (max-width: 767px) {
  .float-trigger { right: var(--space-3); bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px) + var(--space-3)); }
  .float-window, .float-window.is-expanded { left: var(--space-2); right: var(--space-2); width: auto; bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px) + var(--space-2)); height: min(30rem, calc(100dvh - var(--size-bottom-nav) - env(safe-area-inset-bottom, 0px) - 4.5rem)); }
  .win-btn, .win-seg, .win-chip { min-height: var(--size-touch); }
  .win-btn { min-width: var(--size-touch); justify-content: center; padding: 0 12px; }
}
@media (max-height: 460px) { .float-window, .float-window.is-expanded { top: var(--space-2); bottom: var(--space-2); height: auto; max-height: calc(100dvh - 16px); } }
</style>
