import type { FastifyInstance } from 'fastify';
import { AppError } from '../../shared/errors.ts';
import { nowIsoShanghai } from '../../shared/time.ts';
import { normalizeReferenceTime } from '../capture/index.ts';
import type { AssistantService } from './service.ts';
import type { AssistantMessageInput } from './types.ts';

const MAX_MESSAGES = 20;
const MAX_CONTENT_LENGTH = 1000;

/** AI 对话 HTTP 路由参数。 */
export interface AssistantRoutesOptions {
  readonly service: AssistantService;
}

function invalidChatParam(message: string, field: string): AppError {
  return new AppError('INVALID_ASSISTANT_INPUT', 422, message, { field });
}

function parseMessages(raw: unknown): AssistantMessageInput[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw invalidChatParam('messages 必须是非空数组。', 'messages');
  }
  if (raw.length > MAX_MESSAGES) {
    throw invalidChatParam(`messages 最多保留 ${MAX_MESSAGES} 条对话轮次。`, 'messages');
  }

  const parsed: AssistantMessageInput[] = raw.map((item, idx) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw invalidChatParam(`messages[${idx}] 必须是对象。`, `messages[${idx}]`);
    }
    const record = item as { role?: unknown; content?: unknown };
    if (record.role !== 'user' && record.role !== 'assistant') {
      throw invalidChatParam(
        `messages[${idx}].role 必须是 user 或 assistant。`,
        `messages[${idx}].role`
      );
    }
    if (typeof record.content !== 'string' || record.content.trim() === '') {
      throw invalidChatParam(
        `messages[${idx}].content 必须是非空字符串。`,
        `messages[${idx}].content`
      );
    }
    const trimmed = record.content.trim();
    if (trimmed.length > MAX_CONTENT_LENGTH) {
      throw invalidChatParam(
        `messages[${idx}].content 长度不能超过 ${MAX_CONTENT_LENGTH} 字符。`,
        `messages[${idx}].content`
      );
    }
    return { role: record.role, content: trimmed };
  });

  if (parsed[parsed.length - 1]?.role !== 'user') {
    throw invalidChatParam('最后一条消息必须来自 user。', 'messages');
  }

  return parsed;
}

function parseSentAt(raw: unknown): string {
  if (raw === undefined) {
    return nowIsoShanghai();
  }
  if (typeof raw !== 'string') {
    throw invalidChatParam('sentAt 必须是 ISO-8601 时间字符串。', 'sentAt');
  }
  try {
    return normalizeReferenceTime(raw);
  } catch (error: unknown) {
    throw invalidChatParam(
      error instanceof Error ? error.message : 'sentAt 不是合法的 ISO-8601 时间。',
      'sentAt'
    );
  }
}

/** 注册「问问其喵」多轮 Agent 对话路由（POST /api/assistant/chat）。 */
export async function registerAssistantRoutes(
  app: FastifyInstance,
  options: AssistantRoutesOptions
): Promise<void> {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          field: error.field,
          ...(error.details === undefined ? {} : { details: error.details })
        }
      });
    }
    const errCode = (error as { code?: unknown }).code;
    if (errCode === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply.status(413).send({
        error: {
          code: 'INVALID_ASSISTANT_INPUT',
          message: '对话请求体过大。',
          field: 'body'
        }
      });
    }
    if (
      errCode === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' ||
      errCode === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
      errCode === 'FST_ERR_CTP_EMPTY_JSON_BODY'
    ) {
      return reply.status(422).send({
        error: {
          code: 'INVALID_ASSISTANT_INPUT',
          message: '请求头必须是 application/json 且请求体为合法 JSON 对象。',
          field: 'body'
        }
      });
    }
    request.log.error({ err: error }, 'unhandled assistant route error');
    return reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' }
    });
  });

  app.post('/api/assistant/chat', async (request, reply) => {
    if (
      typeof request.body !== 'object' ||
      request.body === null ||
      Array.isArray(request.body)
    ) {
      throw invalidChatParam('请求体必须是 JSON 对象。', 'body');
    }
    const body = request.body as { messages?: unknown; sentAt?: unknown };
    const messages = parseMessages(body.messages);
    const sentAt = parseSentAt(body.sentAt);
    const result = await options.service.chat({
      messages,
      sentAt,
      userId: request.authUserId
    });
    return reply.status(200).send(result);
  });
}
