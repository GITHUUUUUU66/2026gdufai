<script setup lang="ts">
import { inject, onBeforeUnmount, ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import { getCategories, getStats } from '../api/index';
import { recognize } from '../api/capture';
import { isMockEnabled } from '../api/request';
import { captureContextKey, useCaptureFlow } from '../composables/useCaptureFlow';
import { DEMO_TODAY } from '../mock/data';
import { answerQuestion, parseQuestion } from '../query';
import { nowIso } from '../utils/datetime';
import AssistantCard, { type AssistantMessage } from '../components/AssistantCard.vue';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const hasProvider = inject(captureContextKey, null);
const captureFlow = hasProvider ? useCaptureFlow() : null;
const isMock = isMockEnabled();

const quickPrompts = ['本月花了多少？', '上个月吃饭花了多少？', '近 7 天哪类花得最多？', '今天有几笔？'];
const mode = ref<'query' | 'capture'>('query');
const input = ref('');
const busy = ref(false);
const messages = ref<AssistantMessage[]>([
  {
    id: 'welcome',
    role: 'assistant',
    kind: 'text',
    text: '你好，我是其喵理财助手。你可以直接问我收支统计，或把记账描述发给我生成待核对草稿。',
  },
]);
let controller: AbortController | undefined;

function isValidDraftList(value: unknown): value is CaptureDraft[] {
  return Array.isArray(value) && value.length > 0 && value.every(item =>
    typeof item === 'object' && item !== null
    && typeof (item as CaptureDraft).rawText === 'string'
    && ((item as CaptureDraft).amount === null || typeof (item as CaptureDraft).amount === 'number'));
}

function pushMsg(msg: Omit<AssistantMessage, 'id'>): void {
  messages.value.push({ ...msg, id: `${Date.now()}-${messages.value.length}` });
}

async function send(preset?: string): Promise<void> {
  const text = (preset ?? input.value).trim();
  if (busy.value || !text) return;
  if (!preset) input.value = '';
  pushMsg({ role: 'user', kind: 'text', text });
  busy.value = true;
  controller?.abort();
  controller = new AbortController();
  try {
    if (mode.value === 'capture' && !isMock) {
      const drafts = await recognize(text, controller.signal);
      if (!isValidDraftList(drafts)) throw new Error('识别结果格式异常，请重试。');
      if (captureFlow) captureFlow.prepare(drafts);
      pushMsg({ role: 'assistant', kind: 'drafts', text: `已为你生成 ${drafts.length} 条待确认草稿，请前往智能记账核对后再提交：`, drafts });
    } else {
      const today = isMock ? DEMO_TODAY : nowIso().slice(0, 10);
      const plan = parseQuestion(text, await getCategories(), today);
      const reply = answerQuestion(plan, await getStats(plan.query));
      pushMsg({ role: 'assistant', kind: 'answer', text: reply });
    }
  } catch (err: unknown) {
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    pushMsg({ role: 'assistant', kind: 'error', text: err instanceof Error ? err.message : '请求失败，请重试。' });
  } finally {
    busy.value = false;
  }
}

onBeforeUnmount(() => controller?.abort());
</script>

<template>
  <section class="assistant-page" aria-label="AI 助手对话">
    <header class="assistant-head">
      <div class="head-copy">
        <h1>AI 助手 · 问问其喵</h1>
        <p class="mode-badge" role="status">{{ isMock ? '演示模式 · 本地规则查账' : '真实模式 · 查账与智能识别' }}</p>
      </div>
      <div v-if="!isMock" class="segmented" role="radiogroup" aria-label="对话模式">
        <label class="seg-option" :class="{ 'is-active': mode === 'query' }">
          <input type="radio" name="assistant-mode" value="query" :checked="mode === 'query'" @change="mode = 'query'" />
          <span>查账问答</span>
        </label>
        <label class="seg-option" :class="{ 'is-active': mode === 'capture' }">
          <input type="radio" name="assistant-mode" value="capture" :checked="mode === 'capture'" @change="mode = 'capture'" />
          <span>识别记账</span>
        </label>
      </div>
    </header>

    <div class="chips" aria-label="快捷问句">
      <button v-for="q in quickPrompts" :key="q" type="button" class="chip" :disabled="busy" @click="send(q)">{{ q }}</button>
    </div>

    <div class="stream" role="log" aria-live="polite">
      <AssistantCard v-for="msg in messages" :key="msg.id" :message="msg" />
    </div>

    <form class="composer" @submit.prevent="send()">
      <label class="sr-only" for="assistant-input">输入问题或记账描述</label>
      <input
        id="assistant-input"
        v-model="input"
        :placeholder="mode === 'capture' && !isMock ? '例如：午饭麻辣烫 24.5 元' : '问问账本，例如：上个月吃饭花了多少？'"
        maxlength="160"
        :disabled="busy"
      />
      <button type="submit" class="send-btn" :disabled="busy || !input.trim()">{{ busy ? '思考中…' : '发送' }}</button>
    </form>
  </section>
</template>

<style scoped>
.assistant-page { display: flex; flex-direction: column; gap: var(--space-3); min-height: calc(100dvh - 9rem); }
.assistant-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.head-copy h1 { margin: 0; font-size: var(--text-xl); }
.mode-badge { margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--color-text-muted); }
.segmented { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: var(--space-1); background: var(--color-surface-muted); border-radius: var(--radius-md); gap: var(--space-1); }
.seg-option { position: relative; min-height: var(--size-touch); padding: 0 var(--space-3); display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); font-size: var(--text-sm); cursor: pointer; color: var(--color-text-muted); }
.seg-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.seg-option.is-active { background: var(--color-surface); color: var(--color-text); font-weight: 600; box-shadow: var(--shadow-sm); }
.chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.chip { min-height: var(--size-touch); padding: var(--space-1) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-pill); background: var(--color-surface); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.stream { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-2) 0; }
.composer { position: sticky; bottom: env(safe-area-inset-bottom, 0px); display: flex; gap: var(--space-2); padding: var(--space-2); background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); box-shadow: var(--shadow-sm); }
.composer input { flex: 1; min-width: 0; min-height: var(--size-touch); padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); font-family: inherit; font-size: var(--text-base); }
.send-btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: 0; border-radius: var(--radius-md); background: var(--color-primary); color: var(--color-primary-contrast); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
.send-btn:disabled { opacity: 0.55; cursor: not-allowed; }
@media (max-width: 767px) { .assistant-page { min-height: calc(100dvh - var(--size-bottom-nav) - 6rem); } .composer { bottom: calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px)); } }
</style>
