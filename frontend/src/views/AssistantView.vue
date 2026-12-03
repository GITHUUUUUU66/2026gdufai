<script setup lang="ts">
import { computed, inject, onBeforeUnmount } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import { captureContextKey, useCaptureFlow } from '../composables/useCaptureFlow';
import {
  openAssistantNewWindow,
  QUICK_PROMPTS,
  STANDALONE_ASSISTANT_PATH,
  useAssistantChat,
} from '../composables/useAssistantChat';
import AssistantCard from '../components/AssistantCard.vue';

const route = inject(routeLocationKey, null);
const router = inject(routerKey, null);
const chat = useAssistantChat();
const hasProvider = inject(captureContextKey, null);
const captureFlow = hasProvider ? useCaptureFlow() : null;
const isStandalone = computed(() => route?.query.window === 'standalone');

function onPopout(ev: MouseEvent): void {
  if (openAssistantNewWindow()) ev.preventDefault();
}

function onSend(preset?: string): void {
  void chat.send(preset, captureFlow ? drafts => captureFlow.prepare(drafts) : undefined);
}

onBeforeUnmount(() => chat.abort());
</script>

<template>
  <section class="assistant-page" :class="{ 'is-standalone': isStandalone }" aria-label="AI 助手对话">
    <header class="assistant-head">
      <div class="head-copy">
        <h1>AI 助手 · 问问其喵</h1>
        <p class="mode-badge" role="status">
          {{ isStandalone ? '独立对话窗口 · ' : '' }}{{ chat.isMock ? '演示模式 · 本地规则查账' : '真实模式 · AI 助手自由对话' }}
        </p>
      </div>
      <div class="head-actions">
        <div v-if="!chat.isMock" class="segmented" role="radiogroup" aria-label="对话模式">
          <label class="seg-option" :class="{ 'is-active': chat.mode.value === 'query' }">
            <input type="radio" name="assistant-mode" value="query" :checked="chat.mode.value === 'query'" @change="chat.mode.value = 'query'" />
            <span>查账问答</span>
          </label>
          <label class="seg-option" :class="{ 'is-active': chat.mode.value === 'capture' }">
            <input type="radio" name="assistant-mode" value="capture" :checked="chat.mode.value === 'capture'" @change="chat.mode.value = 'capture'" />
            <span>识别记账</span>
          </label>
        </div>
        <a
          v-if="!isStandalone"
          :href="STANDALONE_ASSISTANT_PATH"
          target="_blank"
          rel="noopener noreferrer"
          class="window-link"
          @click="onPopout"
        >独立新窗口打开 ↗</a>
        <a
          v-else
          href="/"
          class="window-link"
          @click.prevent="router?.push('/')"
        >返回主应用</a>
      </div>
    </header>

    <div class="chips" aria-label="快捷问句">
      <button v-for="q in QUICK_PROMPTS" :key="q" type="button" class="chip" :disabled="chat.busy.value" @click="onSend(q)">{{ q }}</button>
    </div>

    <div class="stream" role="log" aria-live="polite">
      <AssistantCard v-for="msg in chat.messages.value" :key="msg.id" :message="msg" />
    </div>

    <form class="composer" @submit.prevent="onSend()">
      <label class="sr-only" for="assistant-input">输入问题或记账描述</label>
      <input
        id="assistant-input"
        v-model="chat.input.value"
        :placeholder="chat.isMock ? '问问账本，例如：上个月吃饭花了多少？' : chat.mode.value === 'capture' ? '例如：午饭麻辣烫 24.5 元' : '自由提问账单、预算、消费分析，或直接说一笔消费'"
        maxlength="160"
        :disabled="chat.busy.value"
      />
      <button type="submit" class="send-btn" :disabled="chat.busy.value || !chat.input.value.trim()">
        {{ chat.busy.value ? '思考中…' : '发送' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.assistant-page { display: flex; flex-direction: column; gap: var(--space-3); min-height: calc(100dvh - 9rem); }
.assistant-page.is-standalone { min-height: calc(100dvh - 2.5rem); }
.assistant-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.head-copy h1 { margin: 0; font-size: var(--text-xl); color: var(--cosmos-lunar); }
.head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.mode-badge { margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--color-text-muted); }
.segmented { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--space-1); background: var(--color-surface-muted); border-radius: var(--radius-md); gap: var(--space-1); }
.seg-option { position: relative; min-height: var(--size-touch); padding: 0 var(--space-3); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-muted); }
.seg-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg-option.is-active { background: rgba(165, 180, 252, 0.22); border: var(--border-width) solid rgba(199, 231, 255, 0.28); color: var(--cosmos-lunar); font-weight: 600; box-shadow: var(--shadow-sm); }
.window-link { min-height: var(--size-touch); padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); border: var(--border-width) solid var(--cosmos-glass-edge-spec); background: var(--cosmos-glass-fill); color: var(--cosmos-ice); font-size: var(--text-xs); font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; }
.chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.chip { min-height: var(--size-touch); padding: var(--space-1) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-surface); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.stream { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-2) 0; }
.composer { position: sticky; bottom: env(safe-area-inset-bottom, 0px); display: flex; gap: var(--space-2); padding: var(--space-2); background: rgba(7, 5, 16, 0.88); backdrop-filter: blur(var(--cosmos-glass-blur)); border: var(--border-width) solid var(--cosmos-glass-edge-spec); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); }
.composer input { flex: 1; min-width: 0; min-height: var(--size-touch); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--cosmos-deep); color: var(--cosmos-lunar); font-family: inherit; font-size: var(--text-base); }
.send-btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: 0; border-radius: var(--radius-md); background: var(--color-primary); color: var(--color-primary-contrast); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
.send-btn:disabled { opacity: 0.55; cursor: not-allowed; }
@media (max-width: 767px) { .assistant-page { min-height: calc(100dvh - var(--size-bottom-nav) - 6rem); } .assistant-page.is-standalone { min-height: calc(100dvh - 2rem); } .composer { bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px)); } .assistant-page.is-standalone .composer { bottom: env(safe-area-inset-bottom, 0px); } }
</style>
