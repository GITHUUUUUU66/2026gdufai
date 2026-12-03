import { inject, ref, type InjectionKey, type Ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import type { AssistantMessage } from '../components/AssistantCard.vue';
import { getCategories, getStats, listTransactions } from '../api/index';
import { sendAssistantChat, type AssistantChatTurn } from '../api/assistant';
import { recognize } from '../api/capture';
import { isMockEnabled } from '../api/request';
import { DEMO_TODAY } from '../mock/data';
import { answerKeywordQuery, answerQuestion, planLedgerQuery } from '../query';
import { nowIso } from '../utils/datetime';

export const QUICK_PROMPTS = ['本月花了多少？', '上个月吃饭花了多少？', '近 7 天哪类花得最多？', '今天有几笔？'] as const;
export const STANDALONE_ASSISTANT_PATH = '/assistant?window=standalone';

const WELCOME_MESSAGE: AssistantMessage = {
  id: 'welcome',
  role: 'assistant',
  kind: 'text',
  text: '你好，我是其喵理财助手。你可以自由询问账单、预算与消费分析，也可以直接把记账描述发给我生成待核对草稿。',
};

export interface AssistantChatSession {
  isMock: boolean;
  mode: Ref<'query' | 'capture'>;
  input: Ref<string>;
  busy: Ref<boolean>;
  messages: Ref<AssistantMessage[]>;
  send: (preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean) => Promise<void>;
  reset: () => void;
  abort: () => void;
}

export const assistantChatKey: InjectionKey<AssistantChatSession> = Symbol('assistantChat');

export function openAssistantNewWindow(): Window | null {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return null;
  return window.open(
    STANDALONE_ASSISTANT_PATH,
    'qimiao-assistant-window',
    'popup=yes,width=460,height=720,resizable=yes,scrollbars=yes',
  );
}

function isValidDraftList(value: unknown): value is CaptureDraft[] {
  return Array.isArray(value) && value.length > 0 && value.every(item =>
    typeof item === 'object' && item !== null
    && typeof (item as CaptureDraft).rawText === 'string'
    && ((item as CaptureDraft).amount === null || typeof (item as CaptureDraft).amount === 'number'));
}

function buildChatHistory(list: readonly AssistantMessage[]): AssistantChatTurn[] {
  return list
    .filter(item => item.id !== 'welcome' && item.kind !== 'error' && item.text.trim() !== '')
    .slice(-12)
    .map(item => ({ role: item.role, content: item.text.trim() }));
}

export function createAssistantChat(
  openAccessPanel: () => void,
  defaultPrepareDrafts?: (drafts: CaptureDraft[]) => void | boolean,
): AssistantChatSession {
  const isMock = isMockEnabled();
  const mode = ref<'query' | 'capture'>('query');
  const input = ref('');
  const busy = ref(false);
  const messages = ref<AssistantMessage[]>([{ ...WELCOME_MESSAGE }]);
  let controller: AbortController | undefined;
  /** 每次发送/取消递增；只有当前轮次能写回消息，避免清空或切页后残留回复。 */
  let runId = 0;

  const pushMsg = (msg: Omit<AssistantMessage, 'id'>) => {
    messages.value.push({ ...msg, id: `${Date.now()}-${messages.value.length}` });
  };

  function cancel(): void {
    runId += 1;
    controller?.abort();
    controller = undefined;
    busy.value = false;
  }

  const deliverDrafts = (
    drafts: unknown,
    replyText: string,
    run: number,
    prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean,
  ): void => {
    if (!isValidDraftList(drafts)) throw new Error('识别结果格式异常，请重试。');
    const prepared = (prepareDrafts ?? defaultPrepareDrafts)?.(drafts);
    if (run !== runId) return;
    if (prepared === false) {
      pushMsg({ role: 'assistant', kind: 'error', text: '草稿准备失败，请前往智能记账查看提示后再试。' });
      return;
    }
    pushMsg({ role: 'assistant', kind: 'drafts', text: replyText, drafts });
  };

  async function send(preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean): Promise<void> {
    const text = (preset ?? input.value).trim();
    if (busy.value || !text) return;
    if (!preset) input.value = '';
    pushMsg({ role: 'user', kind: 'text', text });
    busy.value = true;
    const run = ++runId;
    const current = new AbortController();
    controller = current;
    try {
      if (mode.value === 'capture' && !isMock) {
        const drafts = await recognize(text, current.signal);
        if (run !== runId) return;
        deliverDrafts(drafts, `已为你生成 ${drafts.length} 条待确认草稿，请前往智能记账核对后再提交：`, run, prepareDrafts);
      } else if (!isMock) {
        const res = await sendAssistantChat(buildChatHistory(messages.value), current.signal);
        if (run !== runId) return;
        if (Array.isArray(res.drafts) && res.drafts.length > 0) {
          deliverDrafts(res.drafts, res.reply, run, prepareDrafts);
        } else {
          pushMsg({ role: 'assistant', kind: 'answer', text: res.reply });
        }
      } else {
        const today = isMock ? DEMO_TODAY : nowIso().slice(0, 10);
        const plan = planLedgerQuery(text, await getCategories(), today);
        const reply = plan.mode === 'stats'
          ? answerQuestion(plan, await getStats(plan.query))
          : answerKeywordQuery(plan, await listTransactions(plan.query, current.signal));
        if (run !== runId) return;
        pushMsg({ role: 'assistant', kind: 'answer', text: reply });
      }
    } catch (err: unknown) {
      if (run !== runId || current.signal.aborted) return;
      if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
      pushMsg({ role: 'assistant', kind: 'error', text: err instanceof Error ? err.message : '请求失败，请重试。' });
    } finally {
      if (run === runId) busy.value = false;
    }
  }

  function reset(): void {
    cancel();
    input.value = '';
    messages.value = [{ ...WELCOME_MESSAGE }];
  }

  return { isMock, mode, input, busy, messages, send, reset, abort: cancel };
}

export function useAssistantChat(): AssistantChatSession {
  const injected = inject(assistantChatKey, null);
  if (injected) return injected;
  return createAssistantChat(inject<() => void>('openAccessPanel', () => {}));
}
