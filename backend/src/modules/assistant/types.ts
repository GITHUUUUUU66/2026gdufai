import type { CaptureDraft } from '../capture/index.ts';

/** 对话消息角色。 */
export type AssistantRole = 'user' | 'assistant';

/** 前端传入的对话轮次记录。 */
export interface AssistantMessageInput {
  readonly role: AssistantRole;
  readonly content: string;
}

/** POST /api/assistant/chat 请求载荷。 */
export interface AssistantChatRequest {
  readonly messages: readonly AssistantMessageInput[];
  readonly sentAt: string;
  readonly userId?: string;
}

/** POST /api/assistant/chat 响应载荷。 */
export interface AssistantChatResult {
  readonly reply: string;
  readonly drafts?: readonly CaptureDraft[];
  readonly usedTools: readonly string[];
}

/** OpenAI / DeepSeek Responses API 扁平化函数工具定义。 */
export interface ResponsesToolDefinition {
  readonly type: 'function';
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}

/** Responses API 返回的函数调用项。 */
export interface ResponsesFunctionCallItem {
  readonly type: 'function_call';
  readonly call_id: string;
  readonly name: string;
  readonly arguments: string;
  readonly id?: string;
  readonly status?: string;
}

/** Responses API input 数组条目（消息、工具结果或上游透传的推理/调用条目）。 */
export type ResponsesInputItem =
  | { readonly role: AssistantRole; readonly content: string }
  | { readonly type: 'function_call_output'; readonly call_id: string; readonly output: string }
  | Record<string, unknown>;

/** 单轮 Responses API 调用解析结果。 */
export interface ResponsesTurnResult {
  readonly rawOutput: readonly Record<string, unknown>[];
  readonly functionCalls: readonly ResponsesFunctionCallItem[];
  readonly outputText: string;
}

/** 单轮 Responses API 客户端入参。 */
export interface CreateResponseInput {
  readonly instructions: string;
  readonly input: readonly ResponsesInputItem[];
  readonly tools?: readonly ResponsesToolDefinition[];
}

/** 对话服务依赖的 Responses API 客户端抽象（便于测试注入 stub）。 */
export interface AssistantResponsesClient {
  createResponse: (input: CreateResponseInput) => Promise<ResponsesTurnResult>;
}
