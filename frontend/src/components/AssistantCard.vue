<script setup lang="ts">
import { ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import ChatInlineDraftCard from './chat/ChatInlineDraftCard.vue';
import MarkdownText from './chat/MarkdownText.vue';
import type { InlineDraftItemState } from './chat/inline-draft-state';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  kind: 'text' | 'answer' | 'drafts' | 'error';
  text: string;
  drafts?: CaptureDraft[];
  inlineDrafts?: InlineDraftItemState[];
}

const props = defineProps<{ message: AssistantMessage }>();
const copied = ref(false);

async function copyText(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(props.message.text).catch(() => {});
  }
  copied.value = true;
  setTimeout(() => { copied.value = false; }, 1400);
}
</script>

<template>
  <article class="msg-card" :class="[`is-${message.role}`, `kind-${message.kind}`]">
    <div v-if="message.role === 'assistant'" class="msg-head">
      <span class="ai-badge" aria-hidden="true">✦</span>
      <span class="ai-name">其喵助手</span>
      <button v-if="message.text && message.kind !== 'error'" type="button" class="copy-btn" @click="copyText">
        {{ copied ? '已复制' : '复制' }}
      </button>
    </div>
    <p v-if="message.kind === 'error'" class="msg-text" role="alert">{{ message.text }}</p>
    <MarkdownText v-else-if="message.role === 'assistant'" :text="message.text" />
    <p v-else class="msg-text">{{ message.text }}</p>

    <ChatInlineDraftCard
      v-if="message.kind === 'drafts' && message.drafts?.length"
      :drafts="message.drafts"
      :states="message.inlineDrafts"
      :message-id="message.id"
    />
  </article>
</template>

<style scoped>
.msg-card { max-width: min(100%, 40rem); padding: var(--space-3) var(--space-4); border-radius: var(--radius-lg); border: var(--border-width) solid var(--color-border); background: rgba(14, 11, 28, 0.72); backdrop-filter: blur(12px); display: flex; flex-direction: column; gap: var(--space-2); }
.msg-card.is-user { align-self: flex-end; background: rgba(165, 180, 252, 0.16); border-color: rgba(165, 180, 252, 0.36); color: var(--cosmos-lunar); }
.msg-card.is-assistant { align-self: flex-start; }
.msg-card.kind-error { background: var(--color-danger-bg); border-color: var(--color-danger); color: var(--color-danger); }
.msg-head { display: flex; align-items: center; gap: 6px; font-size: var(--text-xs); color: var(--cosmos-slate); }
.ai-badge { color: var(--cosmos-ice); }
.ai-name { font-weight: 600; color: var(--cosmos-lunar); }
.copy-btn { margin-left: auto; border: 0; background: transparent; color: var(--cosmos-slate); font: inherit; font-size: 11px; cursor: pointer; padding: 2px 6px; border-radius: var(--radius-sm); }
.copy-btn:hover { background: rgba(255, 255, 255, 0.08); color: var(--cosmos-lunar); }
.msg-text { margin: 0; font-size: var(--text-sm); line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
