import { inject, ref, type InjectionKey, type Ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import type { AssistantMessage } from '../components/AssistantCard.vue';
import { getCategories, getStats } from '../api/index';
import { recognize } from '../api/capture';
import { isMockEnabled } from '../api/request';
import { DEMO_TODAY } from '../mock/data';
import { answerQuestion, parseQuestion } from '../query';
import { nowIso } from '../utils/datetime';

export const QUICK_PROMPTS = ['本月花了多少？', '上个月吃饭花了多少？', '近 7 天哪类花得最多？', '今天有几笔？'] as const;
export const STANDALONE_ASSISTANT_PATH = '/assistant?window=standalone';

const WELCOME_MESSAGE: AssistantMessage = {
  id: 'welcome',
  role: 'assistant',
  kind: 'text',
  text: '你好，我是其喵理财助手。你可以直接问我收支统计，或把记账描述发给我生成待核对草稿。',
};

export interface AssistantChatSession {
  isMock: boolean;
  mode: Ref<'query' | 'capture'>;
  input: Ref<string>;
  busy: Ref<boolean>;
  messages: Ref<AssistantMessage[]>;
  send: (preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void) => Promise<void>;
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

export function createAssistantChat(
  openAccessPanel: () => void,
  defaultPrepareDrafts?: (drafts: CaptureDraft[]) => void,
): AssistantChatSession {
  const isMock = isMockEnabled();
  const mode = ref<'query' | 'capture'>('query');
  const input = ref('');
  const busy = ref(false);
  const messages = ref<AssistantMessage[]>([{ ...WELCOME_MESSAGE }]);
  let controller: AbortController | undefined;

  const pushMsg = (msg: Omit<AssistantMessage, 'id'>) => {
    messages.value.push({ ...msg, id: `${Date.now()}-${messages.value.length}` });
  };

  async function send(preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void): Promise<void> {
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
        (prepareDrafts ?? defaultPrepareDrafts)?.(drafts);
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

  function reset(): void {
    controller?.abort();
    busy.value = false;
    input.value = '';
    messages.value = [{ ...WELCOME_MESSAGE }];
  }

  return { isMock, mode, input, busy, messages, send, reset, abort: () => controller?.abort() };
}

export function useAssistantChat(): AssistantChatSession {
  const injected = inject(assistantChatKey, null);
  if (injected) return injected;
  return createAssistantChat(inject<() => void>('openAccessPanel', () => {}));
}
