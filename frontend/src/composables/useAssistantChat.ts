import { inject, ref, type InjectionKey, type Ref } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import type { AssistantMessage } from '../components/AssistantCard.vue';
import { createInlineDraftStates } from '../components/chat/inline-draft-state';
import { getCategories, getStats, listTransactions } from '../api/index';
import { sendAssistantChat, type AssistantChatTurn } from '../api/assistant';
import { recognize, uploadCaptureFile } from '../api/capture';
import { isMockEnabled } from '../api/request';
import { DEMO_TODAY } from '../mock/data';
import { answerKeywordQuery, answerQuestion, planLedgerQuery } from '../query';
import { deviceDateKey } from '../utils/datetime';
import { createMockAttachmentDraft, looksLikeCaptureIntent, parseLocalCaptureText } from '../utils/local-capture-parser';
import { useChatSessions, type ChatThread } from './useChatSessions';

export const QUICK_PROMPTS = ['中午吃饭花了 20 块', '本月花了多少？', '上个月吃饭花了多少？', '近 7 天哪类花得最多？'] as const;
let msgSeq = 0;
const makeWelcome = (): AssistantMessage => ({
  id: 'welcome', role: 'assistant', kind: 'text',
  text: '你好，我是其喵理财助手。你可以自由询问账单、预算与消费分析，也可以直接发一句话、小票或语音让我生成可核对草稿。',
});

export interface AssistantChatSession {
  isMock: boolean; mode: Ref<'query' | 'capture'>; input: Ref<string>; busy: Ref<boolean>;
  messages: Ref<AssistantMessage[]>; sessions: Ref<ChatThread[]>; activeSessionId: Ref<string>;
  send: (preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean) => Promise<void>;
  sendQuery: (preset?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean) => Promise<void>;
  sendAttachment: (file: File, caption?: string, prepareDrafts?: (drafts: CaptureDraft[]) => void | boolean) => Promise<void>;
  newThread: () => void; selectThread: (id: string) => void; deleteThread: (id: string) => void;
  reset: () => void;
  resetAll: () => void;
  abort: () => void;
}
export const assistantChatKey: InjectionKey<AssistantChatSession> = Symbol('assistantChat');

const isValidDraftList = (v: unknown): v is CaptureDraft[] =>
  Array.isArray(v) && v.length > 0 && v.every(i => typeof i === 'object' && i !== null
    && typeof (i as CaptureDraft).rawText === 'string' && ((i as CaptureDraft).amount === null || typeof (i as CaptureDraft).amount === 'number'));

const MAX_HISTORY_CONTENT = 1000;

/** 与后端 messages[i].content ≤ 1000（JS length / UTF-16 码元）的限制保持一致。 */
export function clampChatContent(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_HISTORY_CONTENT) return trimmed;
  let out = '';
  for (const char of trimmed) {
    if (out.length + char.length > MAX_HISTORY_CONTENT) break;
    out += char;
  }
  return out;
}

export const buildChatHistory = (list: readonly AssistantMessage[]): AssistantChatTurn[] =>
  list.filter(i => i.id !== 'welcome' && i.kind !== 'error' && i.text.trim() !== '').slice(-12)
    .map(i => ({ role: i.role, content: clampChatContent(i.text) }));

/** 将附件说明合并进识别结果的 rawText；不新增契约字段，也不改动其它识别字段。 */
export function mergeCaptionIntoDrafts(drafts: CaptureDraft[], caption: string): CaptureDraft[] {
  const note = caption.trim();
  if (!note) return drafts;
  const suffix = `补充说明：${note}`;
  return drafts.map(draft => (draft.rawText.includes(suffix) ? draft : { ...draft, rawText: `${draft.rawText}\n${suffix}` }));
}

export function createAssistantChat(
  openAccessPanel: () => void,
  defaultPrepareDrafts?: (drafts: CaptureDraft[]) => void | boolean,
): AssistantChatSession {
  const isMock = isMockEnabled();
  const mode = ref<'query' | 'capture'>('query');
  const input = ref('');
  const busy = ref(false);
  const threadStore = useChatSessions(makeWelcome);
  const messages = ref<AssistantMessage[]>([makeWelcome()]);
  let controller: AbortController | undefined;
  let runId = 0;

  const pushMsg = (msg: Omit<AssistantMessage, 'id'>, explicitId?: string) => {
    const id = explicitId ?? `${Date.now()}-${++msgSeq}`;
    messages.value.push({ ...msg, id });
    threadStore.syncActive(messages.value);
  };
  const cancel = () => { runId += 1; controller?.abort(); controller = undefined; busy.value = false; };
  const deliverDrafts = (drafts: unknown, replyText: string, run: number, prep?: (d: CaptureDraft[]) => void | boolean) => {
    if (!isValidDraftList(drafts)) throw new Error('识别结果格式异常，请重试。');
    const prepared = (prep ?? defaultPrepareDrafts)?.(drafts);
    if (run !== runId) return;
    if (prepared === false) {
      pushMsg({ role: 'assistant', kind: 'error', text: '草稿准备失败，请前往智能记账查看提示后再试。' });
      return;
    }
    const id = `${Date.now()}-${++msgSeq}`;
    pushMsg({ role: 'assistant', kind: 'drafts', text: replyText, drafts, inlineDrafts: createInlineDraftStates(id, drafts) }, id);
  };
  const handleError = (err: unknown, run: number, signal: AbortSignal) => {
    if (run !== runId || signal.aborted) return;
    if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
    pushMsg({ role: 'assistant', kind: 'error', text: err instanceof Error ? err.message : '请求失败，请重试。' });
  };

  async function runTask(userText: string, task: (run: number, signal: AbortSignal) => Promise<void>): Promise<void> {
    if (busy.value) return;
    pushMsg({ role: 'user', kind: 'text', text: userText });
    busy.value = true;
    const run = ++runId;
    const current = new AbortController();
    controller = current;
    try { await task(run, current.signal); }
    catch (err: unknown) { handleError(err, run, current.signal); }
    finally { if (run === runId) busy.value = false; }
  }

  async function sendWithMode(
    preset: string | undefined,
    prep: ((d: CaptureDraft[]) => void | boolean) | undefined,
    effectiveMode: 'query' | 'capture',
  ): Promise<void> {
    const text = (preset ?? input.value).trim();
    if (busy.value || !text) return;
    if (!preset) input.value = '';
    await runTask(text, async (run, signal) => {
      if (effectiveMode === 'capture' && !isMock) {
        const drafts = await recognize(text, signal);
        if (run === runId) deliverDrafts(drafts, `已为你生成 ${drafts.length} 条待确认草稿，可直接核对入库：`, run, prep);
      } else if (!isMock) {
        const res = await sendAssistantChat(buildChatHistory(messages.value), signal);
        if (run !== runId) return;
        if (Array.isArray(res.drafts) && res.drafts.length > 0) deliverDrafts(res.drafts, res.reply, run, prep);
        else pushMsg({ role: 'assistant', kind: 'answer', text: res.reply });
      } else if (effectiveMode === 'capture' || looksLikeCaptureIntent(text)) {
        deliverDrafts([parseLocalCaptureText(text, deviceDateKey())], '已为你解析出 1 条待确认草稿，可在下方直接修改并入库：', run, prep);
      } else {
        const plan = planLedgerQuery(text, await getCategories(), DEMO_TODAY);
        const reply = plan.mode === 'stats'
          ? answerQuestion(plan, await getStats(plan.query))
          : answerKeywordQuery(plan, await listTransactions(plan.query, signal));
        if (run === runId) pushMsg({ role: 'assistant', kind: 'answer', text: reply });
      }
    });
  }

  const send = (preset?: string, prep?: (d: CaptureDraft[]) => void | boolean): Promise<void> =>
    sendWithMode(preset, prep, mode.value);
  /** 首页固定走查账，避免悬浮窗共享的 capture 模式影响首页输入。 */
  const sendQuery = (preset?: string, prep?: (d: CaptureDraft[]) => void | boolean): Promise<void> =>
    sendWithMode(preset, prep, 'query');

  async function sendAttachment(file: File, caption = '', prep?: (d: CaptureDraft[]) => void | boolean): Promise<void> {
    const note = caption.trim();
    const label = note ? `[附件 ${file.name}] ${note}` : `[上传附件] ${file.name}`;
    await runTask(label, async (run, signal) => {
      if (!isMock) {
        const uploaded = await uploadCaptureFile(file, signal);
        if (run !== runId) return;
        const drafts = await recognize(uploaded, signal);
        if (run === runId) deliverDrafts(mergeCaptionIntoDrafts(drafts, note), `已识别附件「${file.name}」，可直接核对后确认入库：`, run, prep);
      } else {
        deliverDrafts([createMockAttachmentDraft(file, note, deviceDateKey())], `已为「${file.name}」生成本地演示草稿，可直接编辑后入库：`, run, prep);
      }
    });
  }

  const swapMessages = (next: AssistantMessage[] | null) => { if (next) { cancel(); input.value = ''; messages.value = next; } };
  const newThread = () => swapMessages(threadStore.createThread());
  const selectThread = (id: string) => swapMessages(threadStore.selectThread(id));
  const deleteThread = (id: string) => swapMessages(threadStore.deleteThread(id));
  const reset = () => { cancel(); input.value = ''; messages.value = [makeWelcome()]; threadStore.syncActive(messages.value); };
  const resetAll = () => { cancel(); input.value = ''; messages.value = threadStore.resetAll(); };

  return {
    isMock, mode, input, busy, messages, sessions: threadStore.sessions, activeSessionId: threadStore.activeSessionId,
    send, sendQuery, sendAttachment, newThread, selectThread, deleteThread, reset, resetAll, abort: cancel,
  };
}

export function useAssistantChat(): AssistantChatSession {
  return inject(assistantChatKey, null) ?? createAssistantChat(inject<() => void>('openAccessPanel', () => {}));
}
