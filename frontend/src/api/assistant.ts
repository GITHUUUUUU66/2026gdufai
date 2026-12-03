import type { CaptureDraft } from '@gduf/capture-flow';
import { nowIso } from '../utils/datetime';
import { createApiError, request } from './request';

/** 对话历史中的单条消息。 */
export interface AssistantChatTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

/** 服务端 Responses API Agent 对话响应。 */
export interface AssistantChatResponse {
  readonly reply: string;
  readonly drafts?: CaptureDraft[];
  readonly usedTools: string[];
}

/** 调用服务端多轮 AI 助手对话接口（POST /api/assistant/chat）。 */
export async function sendAssistantChat(
  messages: readonly AssistantChatTurn[],
  signal: AbortSignal,
): Promise<AssistantChatResponse> {
  const res = await request<AssistantChatResponse>('/api/assistant/chat', {
    method: 'POST',
    body: JSON.stringify({ messages, sentAt: nowIso() }),
    signal,
  });
  if (typeof res.reply !== 'string' || res.reply.trim() === '') {
    throw createApiError('INVALID_RESPONSE', 'AI 对话响应缺少有效回复');
  }
  return res;
}
