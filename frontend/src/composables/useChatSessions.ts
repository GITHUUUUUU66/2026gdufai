import { ref } from 'vue';
import type { AssistantMessage } from '../components/AssistantCard.vue';

export interface ChatThread {
  id: string;
  title: string;
  messages: AssistantMessage[];
}

/** 维护 ChatGPT 侧边栏多会话列表（纯内存，不落库）。 */
export function useChatSessions(createWelcome: () => AssistantMessage) {
  const initialId = `thread-${Date.now()}`;
  const sessions = ref<ChatThread[]>([{ id: initialId, title: '新对话', messages: [createWelcome()] }]);
  const activeSessionId = ref(initialId);

  function deriveTitle(msgs: readonly AssistantMessage[]): string {
    const firstUser = msgs.find(m => m.role === 'user' && m.text.trim());
    if (!firstUser) return '新对话';
    const chars = [...firstUser.text.trim()];
    return chars.length > 16 ? `${chars.slice(0, 16).join('')}…` : chars.join('');
  }

  function syncActive(msgs: readonly AssistantMessage[]): void {
    const target = sessions.value.find(s => s.id === activeSessionId.value);
    if (!target) return;
    target.messages = [...msgs];
    target.title = deriveTitle(msgs);
  }

  function createThread(): AssistantMessage[] {
    const id = `thread-${Date.now()}-${sessions.value.length + 1}`;
    const initial = [createWelcome()];
    sessions.value.unshift({ id, title: '新对话', messages: initial });
    activeSessionId.value = id;
    return [...initial];
  }

  function selectThread(id: string): AssistantMessage[] | null {
    const target = sessions.value.find(s => s.id === id);
    if (!target) return null;
    activeSessionId.value = id;
    return [...target.messages];
  }

  function deleteThread(id: string): AssistantMessage[] | null {
    const idx = sessions.value.findIndex(s => s.id === id);
    if (idx === -1) return null;
    sessions.value.splice(idx, 1);
    if (sessions.value.length === 0) {
      return createThread();
    }
    if (activeSessionId.value === id) {
      const next = sessions.value[0]!;
      activeSessionId.value = next.id;
      return [...next.messages];
    }
    return null;
  }

  /** 账号切换时清空全部线程，避免上一个账号的对话被下一个账号看到。 */
  function resetAll(): AssistantMessage[] {
    const id = `thread-${Date.now()}-reset`;
    const initial = [createWelcome()];
    sessions.value = [{ id, title: '新对话', messages: initial }];
    activeSessionId.value = id;
    return [...initial];
  }

  return { sessions, activeSessionId, syncActive, createThread, selectThread, deleteThread, resetAll };
}
