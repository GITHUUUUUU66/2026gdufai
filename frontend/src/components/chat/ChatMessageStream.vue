<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import AssistantCard, { type AssistantMessage } from '../AssistantCard.vue';
import { useChatAutoScroll } from '../../composables/useChatAutoScroll';

const props = defineProps<{ messages: AssistantMessage[]; busy?: boolean; compact?: boolean }>();
const streamEl = ref<HTMLElement | null>(null);
const { showScrollBottom, onScroll, scrollToBottom, captureScrollState, restoreScrollState } = useChatAutoScroll(streamEl);

onMounted(() => { void scrollToBottom(true); });

watch(
  () => [
    props.messages.length,
    props.messages[0]?.id,
    props.messages.at(-1)?.id,
    props.messages.at(-1)?.text,
    props.messages.at(-1)?.drafts?.length ?? 0,
    props.busy,
  ] as const,
  ([len, firstId, lastId, , , isBusy], prev) => {
    const force = !prev || len > prev[0] || firstId !== prev[1] || lastId !== prev[2] || Boolean(isBusy && !prev[5]);
    void scrollToBottom(force);
  },
  { flush: 'post' },
);

defineExpose({
  captureScroll: captureScrollState,
  restoreScroll: restoreScrollState,
  scrollToBottom: () => scrollToBottom(true),
});
</script>

<template>
  <div class="stream-wrap" :class="{ 'is-compact': compact }">
    <div ref="streamEl" class="stream-list" role="log" aria-live="polite" @scroll="onScroll">
      <AssistantCard v-for="msg in messages" :key="msg.id" :message="msg" />
      <div v-if="busy" class="thinking-row" aria-label="AI 正在思考">
        <span class="dot"></span><span class="dot"></span><span class="dot"></span>
        <span>正在思考…</span>
      </div>
    </div>
    <button
      v-if="showScrollBottom"
      type="button"
      class="to-bottom-btn"
      aria-label="回到底部"
      @click="scrollToBottom(true)"
    >↓</button>
  </div>
</template>

<style scoped>
.stream-wrap { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.stream-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-2) 2px; }
.stream-wrap.is-compact .stream-list { gap: var(--space-2); }
.thinking-row { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: var(--radius-pill); background: rgba(165, 180, 252, 0.08); color: var(--cosmos-slate); font-size: var(--text-xs); }
.dot { width: 5px; height: 5px; border-radius: 50%; background: var(--cosmos-ice); animation: pulse 1.2s infinite ease-in-out; }
.dot:nth-child(2) { animation-delay: 0.2s; }
.dot:nth-child(3) { animation-delay: 0.4s; }
@keyframes pulse { 0%, 80%, 100% { opacity: 0.3; } 40% { opacity: 1; } }
.to-bottom-btn { position: absolute; right: 12px; bottom: 12px; width: 34px; height: 34px; border-radius: 50%; border: var(--border-width) solid rgba(199, 231, 255, 0.32); background: var(--color-modal-bg); color: var(--cosmos-lunar); font: inherit; font-weight: 700; cursor: pointer; box-shadow: var(--shadow-md); }
</style>
