import type { AuditConfig } from '../../config/audit.ts';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import { toShanghaiDate } from '../../shared/time.ts';
import type { CaptureDraft, CaptureExtractor } from '../capture/index.ts';
import { listCategoryItems } from '../ledger/repository.ts';
import { buildAssistantInstructions } from './prompts/system-prompt.ts';
import { ASSISTANT_TOOLS, executeAssistantTool, MAX_COLLECTED_DRAFTS } from './tools.ts';
import type {
  AssistantChatRequest,
  AssistantChatResult,
  AssistantResponsesClient,
  ResponsesInputItem
} from './types.ts';

const DEFAULT_MAX_TOOL_ROUNDS = 5;

/** AI 助手对话服务依赖。 */
export interface AssistantServiceDeps {
  readonly db: Db;
  readonly userId: string;
  readonly client: AssistantResponsesClient;
  readonly captureExtractor: CaptureExtractor;
  readonly maxToolRounds?: number;
  /** 月度审计阈值；缺省时工具内使用契约默认值。 */
  readonly auditConfig?: AuditConfig;
}

/** AI 助手对话服务接口。 */
export interface AssistantService {
  chat: (request: AssistantChatRequest) => Promise<AssistantChatResult>;
}

/**
 * 创建基于 Responses API（/v1/responses）与受控工具调用的多轮对话服务。
 * 保持服务端无状态，每次按需通过工具读取 M2/M4/M1 真实数据并透传模型推理/调用项。
 */
export function createAssistantService(deps: AssistantServiceDeps): AssistantService {
  const maxToolRounds = deps.maxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS;

  return {
    async chat(request: AssistantChatRequest): Promise<AssistantChatResult> {
      const today = toShanghaiDate(request.sentAt);
      const categories = listCategoryItems(deps.db).filter((category) => category.isActive);
      const instructions = buildAssistantInstructions({
        today,
        sentAt: request.sentAt,
        categories
      });

      const input: ResponsesInputItem[] = request.messages.map((msg) => ({
        role: msg.role,
        content: msg.content
      }));
      const collectedDrafts: CaptureDraft[] = [];
      const usedTools = new Set<string>();

      for (let round = 0; round < maxToolRounds; round++) {
        const turn = await deps.client.createResponse({
          instructions,
          input,
          tools: ASSISTANT_TOOLS
        });

        if (turn.functionCalls.length === 0) {
          if (turn.outputText !== '') {
            const drafts = collectedDrafts.slice(0, MAX_COLLECTED_DRAFTS);
            return {
              reply: turn.outputText,
              ...(drafts.length > 0 ? { drafts } : {}),
              usedTools: [...usedTools]
            };
          }
          throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务返回了空回复，请重试。');
        }

        input.push(...turn.rawOutput);
        for (const call of turn.functionCalls) {
          usedTools.add(call.name);
          const output = await executeAssistantTool(call.name, call.arguments, {
            db: deps.db,
            userId: request.userId ?? deps.userId,
            sentAt: request.sentAt,
            captureExtractor: deps.captureExtractor,
            collectedDrafts,
            auditConfig: deps.auditConfig
          });
          input.push({
            type: 'function_call_output',
            call_id: call.call_id,
            output
          });
        }
      }

      const finalTurn = await deps.client.createResponse({
        instructions,
        input
      });
      if (finalTurn.outputText === '') {
        throw new AppError('AI_UPSTREAM_ERROR', 502, 'AI 对话服务未能生成最终回复，请重试。');
      }

      const drafts = collectedDrafts.slice(0, MAX_COLLECTED_DRAFTS);
      return {
        reply: finalTurn.outputText,
        ...(drafts.length > 0 ? { drafts } : {}),
        usedTools: [...usedTools]
      };
    }
  };
}
