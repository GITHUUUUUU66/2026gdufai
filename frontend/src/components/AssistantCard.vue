<script setup lang="ts">
import { inject } from 'vue';
import { routerKey } from 'vue-router';
import type { CaptureDraft } from '@gduf/capture-flow';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  kind: 'text' | 'answer' | 'drafts' | 'error';
  text: string;
  drafts?: CaptureDraft[];
}

defineProps<{ message: AssistantMessage }>();
const router = inject(routerKey, null);
</script>

<template>
  <article class="msg-card" :class="[`is-${message.role}`, `kind-${message.kind}`]">
    <p v-if="message.kind === 'error'" class="msg-text" role="alert">{{ message.text }}</p>
    <p v-else class="msg-text">{{ message.text }}</p>

    <div v-if="message.kind === 'drafts' && message.drafts?.length" class="draft-box">
      <ul class="draft-list">
        <li v-for="(d, idx) in message.drafts" :key="idx">
          <span>{{ d.rawText }}</span>
          <strong>{{ d.amount === null ? '待补金额' : `¥${d.amount}` }}</strong>
        </li>
      </ul>
      <a href="/capture" class="draft-link" @click.prevent="router?.push('/capture')">前往智能记账核对并提交 →</a>
    </div>
  </article>
</template>

<style scoped>
.msg-card {
  max-width: min(100%, 38rem);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  border: var(--border-width) solid var(--color-border);
  background: var(--color-surface);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.msg-card.is-user {
  align-self: flex-end;
  background: var(--color-primary-soft);
  border-color: var(--color-primary);
}

.msg-card.is-assistant {
  align-self: flex-start;
}

.msg-card.kind-error {
  background: var(--color-danger-bg);
  border-color: var(--color-danger);
  color: var(--color-danger);
}

.msg-text {
  margin: 0;
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.draft-box {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-2);
  border-top: var(--border-width) solid var(--color-border);
}

.draft-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--space-1);
}

.draft-list li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.draft-link {
  align-self: flex-start;
  min-height: var(--size-touch);
  display: inline-flex;
  align-items: center;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-primary);
  text-decoration: none;
}
</style>
