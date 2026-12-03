import type { AiConfig } from '../../config/ai.ts';
import { AppError } from '../../shared/errors.ts';
import type {
  AssistantResponsesClient,
  CreateResponseInput,
  ResponsesFunctionCallItem,
  ResponsesTurnResult
} from './types.ts';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 服务端警告日志回调，用于记录上游错误细节而不暴露给客户端。 */
export interface AssistantResponsesLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

/**
 * 在单一超时生命周期内同时覆盖响应头等待与响应体读取，避免上游响应体卡死。
 */
async function runWithTimeout<T>(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  consumeResponse: (response: Response) => Promise<T>,
  logger?: AssistantResponsesLogger
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutError = (): AppError =>
    new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务暂时不可用，请稍后重试。');

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      logger?.warn({ timeoutMs }, 'assistant responses request timed out');
      reject(timeoutError());
    }, timeoutMs);
  });

  const work = (async () => {
    const response = await fetchFn(url, { ...init, signal: controller.signal });
    return await consumeResponse(response);
  })();
  work.catch(() => {});

  try {
    return await Promise.race([work, timeoutPromise]);
  } catch (error: unknown) {
    if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
      throw timeoutError();
    }
    if (error instanceof AppError) {
      throw error;
    }
    logger?.warn(
      { detail: error instanceof Error ? error.message : String(error) },
      'assistant responses network error'
    );
    throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务暂时不可用，请稍后重试。');
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function extractOutputText(
  rawOutput: readonly Record<string, unknown>[],
  topLevelOutputText: unknown
): string {
  const chunks: string[] = [];
  for (const item of rawOutput) {
    if (item.type !== 'message' || !Array.isArray(item.content)) {
      continue;
    }
    for (const part of item.content) {
      if (isPlainObject(part) && part.type === 'output_text' && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  const joined = chunks.join('').trim();
  if (joined !== '') {
    return joined;
  }
  return typeof topLevelOutputText === 'string' ? topLevelOutputText.trim() : '';
}

function parseResponsesPayload(
  payload: unknown,
  logger?: AssistantResponsesLogger
): ResponsesTurnResult {
  if (!isPlainObject(payload)) {
    logger?.warn({}, 'assistant responses payload is not a JSON object');
    throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务暂时不可用，请稍后重试。');
  }
  const rawOutput = Array.isArray(payload.output)
    ? payload.output.filter((item): item is Record<string, unknown> => isPlainObject(item))
    : [];

  const functionCalls: ResponsesFunctionCallItem[] = [];
  for (const item of rawOutput) {
    if (
      item.type === 'function_call' &&
      typeof item.call_id === 'string' &&
      item.call_id.trim() !== '' &&
      typeof item.name === 'string' &&
      item.name.trim() !== '' &&
      typeof item.arguments === 'string'
    ) {
      functionCalls.push({
        type: 'function_call',
        call_id: item.call_id,
        name: item.name,
        arguments: item.arguments,
        ...(typeof item.id === 'string' ? { id: item.id } : {}),
        ...(typeof item.status === 'string' ? { status: item.status } : {})
      });
    }
  }

  return {
    rawOutput,
    functionCalls,
    outputText: extractOutputText(rawOutput, payload.output_text)
  };
}

/**
 * 基于 OpenAI / DeepSeek Responses 协议（POST /responses）创建无状态 Agent 对话客户端。
 * 请求体显式携带 `store: false`（DeepSeek `/v1/responses` 已实测支持），避免上游持久化账单/预算对话；
 * 复用服务端 LLM 配置，不调用 /chat/completions。
 */
export function createResponsesClient(
  config: AiConfig,
  fetchFn: typeof fetch = globalThis.fetch,
  logger?: AssistantResponsesLogger
): AssistantResponsesClient {
  const endpoint = config.llm;

  return {
    async createResponse(input: CreateResponseInput): Promise<ResponsesTurnResult> {
      const apiKey = endpoint.apiKey?.trim() ?? '';
      if (apiKey === '') {
        throw new AppError(
          'AI_UPSTREAM_ERROR',
          503,
          'AI 对话 API Key 未配置，请在服务端环境变量中设置后再调用。'
        );
      }

      const body: Record<string, unknown> = {
        model: endpoint.model,
        instructions: input.instructions,
        input: input.input,
        store: false
      };
      if (input.tools !== undefined && input.tools.length > 0) {
        body.tools = input.tools;
      }

      const payload = await runWithTimeout(
        fetchFn,
        `${endpoint.baseUrl}/responses`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(body)
        },
        config.timeoutMs,
        async (response) => {
          if (!response.ok) {
            const rawDetail = await response.text().catch(() => '');
            const snippet = rawDetail.replace(/\s+/g, ' ').slice(0, 160);
            logger?.warn(
              { status: response.status, detail: snippet },
              'assistant responses upstream error'
            );
            throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务暂时不可用，请稍后重试。');
          }
          try {
            return (await response.json()) as unknown;
          } catch {
            logger?.warn({ status: response.status }, 'assistant responses invalid JSON body');
            throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务暂时不可用，请稍后重试。');
          }
        },
        logger
      );

      return parseResponsesPayload(payload, logger);
    }
  };
}
