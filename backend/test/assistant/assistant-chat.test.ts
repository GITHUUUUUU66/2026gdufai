import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AiConfig, AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import {
  createResponsesClient,
  executeAssistantTool,
  type AssistantResponsesClient,
  type CreateResponseInput
} from '../../src/modules/assistant/index.ts';
import type { CaptureExtractor } from '../../src/modules/capture/index.ts';

function makeAiConfig(overrides: Partial<AiConfig['llm']> = {}, timeoutMs = 5000): AiConfig {
  const llm = {
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test-key',
    model: 'deepseek-flash',
    ...overrides
  };
  return {
    llm,
    ocr: { ...llm, protocol: 'deepseek-ocr' },
    asr: { ...llm, model: 'whisper-1', protocol: 'deepseek-asr' },
    timeoutMs
  };
}

function makeAppConfig(authToken: string | null = null): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    databasePath: ':memory:',
    uploadDir: './uploads',
    authToken,
    demoUserId: 'u_001'
  };
}

function makeStubExtractor(): CaptureExtractor {
  return {
    async extractFromText(input) {
      return {
        ok: true,
        promptVersion: 'm1-text-v1',
        drafts: [
          {
            amount: 24.5,
            merchant: '喜茶',
            occurredAt: input.referenceTime,
            direction: 'expense',
            confidence: 0.92,
            rawText: input.rawText,
            modality: 'text',
            sourceRef: null
          }
        ]
      };
    },
    async extractFollowupPatch() {
      return { ok: true, promptVersion: 'm1-followup-v1', patch: {} };
    },
    async extractFromVoice() {
      return { ok: false, failure: { code: 'EMPTY_INPUT', message: 'stub' } };
    },
    async extractFromImage() {
      return { ok: false, failure: { code: 'EMPTY_INPUT', message: 'stub' } };
    }
  };
}

describe('createResponsesClient (/v1/responses)', () => {
  it('严格请求 /responses 端点并兼容 DeepSeek reasoning + function_call + output[].content[].text', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      calls.push({ url, body });
      if (calls.length === 1) {
        return new Response(
          JSON.stringify({
            id: 'resp_1',
            output: [
              { type: 'reasoning', id: 'r_1', status: 'completed', content: [] },
              {
                type: 'function_call',
                id: 'fc_1',
                call_id: 'call_001',
                name: 'query_stats',
                arguments: '{"dimension":"month","month":"2026-12"}'
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          id: 'resp_2',
          output: [
            {
              type: 'message',
              role: 'assistant',
              content: [{ type: 'output_text', text: '2026年12月支出 ¥120.00。' }]
            }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const client = createResponsesClient(makeAiConfig(), mockFetch);
    const turn1 = await client.createResponse({
      instructions: 'test-instructions',
      input: [{ role: 'user', content: '本月花了多少' }],
      tools: [
        {
          type: 'function',
          name: 'query_stats',
          description: 'stats',
          parameters: { type: 'object', properties: {} }
        }
      ]
    });

    expect(calls[0]?.url).toBe('https://api.deepseek.com/v1/responses');
    expect(calls[0]?.url).not.toContain('/chat/completions');
    expect(calls[0]?.body.store).toBe(false);
    expect(calls[0]?.body.instructions).toBe('test-instructions');
    expect(turn1.rawOutput).toHaveLength(2);
    expect(turn1.functionCalls).toHaveLength(1);
    expect(turn1.functionCalls[0]?.call_id).toBe('call_001');
    expect(turn1.outputText).toBe('');

    const turn2 = await client.createResponse({
      instructions: 'test-instructions',
      input: [{ role: 'user', content: 'hi' }]
    });
    expect(calls[1]?.body.store).toBe(false);
    expect(calls[1]?.body.tools).toBeUndefined();
    expect(turn2.functionCalls).toHaveLength(0);
    expect(turn2.outputText).toBe('2026年12月支出 ¥120.00。');
  });

  it('缺少 API Key 返回 503，上游 502 客户端脱敏仅记服务端日志，200 空 output 报 502，超时返回 502', async () => {
    const noKeyClient = createResponsesClient(makeAiConfig({ apiKey: null }));
    await expect(
      noKeyClient.createResponse({ instructions: 's', input: [{ role: 'user', content: 'hi' }] })
    ).rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR', statusCode: 503 });

    const warnLogs: { obj: Record<string, unknown>; msg: string }[] = [];
    const logger = {
      warn(obj: Record<string, unknown>, msg: string) {
        warnLogs.push({ obj, msg });
      }
    };
    const errorClient = createResponsesClient(
      makeAiConfig(),
      async () => new Response('secret-upstream-detail-internal-trace', { status: 500 }),
      logger
    );
    await expect(
      errorClient.createResponse({ instructions: 's', input: [{ role: 'user', content: 'hi' }] })
    ).rejects.toMatchObject({
      code: 'AI_UPSTREAM_ERROR',
      statusCode: 502,
      message: 'AI 对话服务暂时不可用，请稍后重试。'
    });
    expect(warnLogs).toHaveLength(1);
    expect(warnLogs[0]?.obj).toMatchObject({
      status: 500,
      detail: 'secret-upstream-detail-internal-trace'
    });

    const emptyOutputClient = createResponsesClient(
      makeAiConfig(),
      async () =>
        new Response(JSON.stringify({ id: 'resp_empty', output: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        }),
      logger
    );
    const emptyTurn = await emptyOutputClient.createResponse({
      instructions: 's',
      input: [{ role: 'user', content: 'hi' }]
    });
    expect(emptyTurn.functionCalls).toHaveLength(0);
    expect(emptyTurn.outputText).toBe('');

    const slowClient = createResponsesClient(
      makeAiConfig({}, 80),
      async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
      logger
    );
    await expect(
      slowClient.createResponse({ instructions: 's', input: [{ role: 'user', content: 'hi' }] })
    ).rejects.toMatchObject({ code: 'AI_UPSTREAM_ERROR', statusCode: 502 });
  });
});

describe('POST /api/assistant/chat Agent 多轮对话与工具执行', () => {
  const db = openDatabase(':memory:');
  seedCategories(db);
  seedDemoUser(db, 'u_001');

  const recordedInputs: CreateResponseInput[] = [];
  let scenario: 'free' | 'tools' | 'capture' | 'many_drafts' | 'bad_args' | 'max_rounds' = 'free';
  let roundCounter = 0;

  const stubClient: AssistantResponsesClient = {
    async createResponse(input) {
      recordedInputs.push(input);
      roundCounter += 1;

      if (scenario === 'free') {
        return { rawOutput: [], functionCalls: [], outputText: '你好！我可以帮你查账、分析消费和设定记账草稿。' };
      }

      if (scenario === 'tools') {
        if (roundCounter === 1) {
          return {
            rawOutput: [
              { type: 'reasoning', id: 'rs_1', status: 'completed', content: [] },
              {
                type: 'function_call',
                call_id: 'call_stats',
                name: 'query_stats',
                arguments: '{"dimension":"month","month":"2026-12","breakdownBy":"category"}'
              },
              {
                type: 'function_call',
                call_id: 'call_budget',
                name: 'get_budgets',
                arguments: '{"month":"2026-12"}'
              }
            ],
            functionCalls: [
              {
                type: 'function_call',
                call_id: 'call_stats',
                name: 'query_stats',
                arguments: '{"dimension":"month","month":"2026-12","breakdownBy":"category"}'
              },
              {
                type: 'function_call',
                call_id: 'call_budget',
                name: 'get_budgets',
                arguments: '{"month":"2026-12"}'
              }
            ],
            outputText: ''
          };
        }
        return {
          rawOutput: [],
          functionCalls: [],
          outputText: '你 2026 年 12 月共支出 ¥45.00，总预算 ¥2000.00，目前处于 normal 状态。'
        };
      }

      if (scenario === 'capture') {
        if (roundCounter === 1) {
          return {
            rawOutput: [
              {
                type: 'function_call',
                call_id: 'call_cap',
                name: 'create_capture_draft',
                arguments: '{"rawText":"买喜茶花了 24.5 元"}'
              }
            ],
            functionCalls: [
              {
                type: 'function_call',
                call_id: 'call_cap',
                name: 'create_capture_draft',
                arguments: '{"rawText":"买喜茶花了 24.5 元"}'
              }
            ],
            outputText: ''
          };
        }
        return {
          rawOutput: [],
          functionCalls: [],
          outputText: '已为你生成待核对草稿，请前往智能记账页面确认提交。'
        };
      }

      if (scenario === 'many_drafts') {
        if (roundCounter === 1) {
          const calls = Array.from({ length: 25 }, (_, index) => ({
            type: 'function_call' as const,
            call_id: `call_cap_${index}`,
            name: 'create_capture_draft',
            arguments: JSON.stringify({ rawText: `第 ${index + 1} 笔 10 元` })
          }));
          return { rawOutput: calls, functionCalls: calls, outputText: '' };
        }
        return { rawOutput: [], functionCalls: [], outputText: '已生成草稿。' };
      }

      if (scenario === 'bad_args') {
        if (roundCounter === 1) {
          return {
            rawOutput: [
              {
                type: 'function_call',
                call_id: 'call_bad',
                name: 'query_stats',
                arguments: '{broken-json'
              }
            ],
            functionCalls: [
              {
                type: 'function_call',
                call_id: 'call_bad',
                name: 'query_stats',
                arguments: '{broken-json'
              }
            ],
            outputText: ''
          };
        }
        return { rawOutput: [], functionCalls: [], outputText: '参数异常已恢复。' };
      }

      if (input.tools !== undefined) {
        return {
          rawOutput: [
            {
              type: 'function_call',
              call_id: `call_loop_${roundCounter}`,
              name: 'get_recording_progress',
              arguments: '{}'
            }
          ],
          functionCalls: [
            {
              type: 'function_call',
              call_id: `call_loop_${roundCounter}`,
              name: 'get_recording_progress',
              arguments: '{}'
            }
          ],
          outputText: ''
        };
      }
      return { rawOutput: [], functionCalls: [], outputText: '已达到最大工具轮次，直接汇总回复。' };
    }
  };

  const app = buildApp({
    config: makeAppConfig(),
    db,
    captureExtractor: makeStubExtractor(),
    assistantClient: stubClient
  });

  it('seed test transaction and budget via contract endpoints', async () => {
    const importRes = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      payload: {
        version: 1,
        batchId: 'b_ast_seed',
        sentAt: '2026-12-03T12:20:00+08:00',
        records: [
          {
            recordId: 'r_ast_1',
            userId: 'u_001',
            direction: 'expense',
            amount: 45,
            merchant: '牛肉面馆',
            occurredAt: '2026-12-03T12:15:00+08:00',
            chatAt: null,
            rawText: '午饭吃牛肉面 45 元',
            modality: 'text',
            sourceRef: null,
            confidence: 0.95,
            idempotencyKey: 'k_ast_seed_1'
          }
        ]
      }
    });
    expect(importRes.statusCode).toBe(201);

    const budgetRes = await app.inject({
      method: 'PUT',
      url: '/api/budgets',
      payload: {
        month: '2026-12',
        scope: 'total',
        categoryId: null,
        amountCents: 200000,
        alertThresholds: [80, 100]
      }
    });
    expect(budgetRes.statusCode).toBe(200);
  });

  afterAll(async () => {
    await app.close();
    db.close();
  });

  it('支持自由对话且注入日期与数据库类别上下文', async () => {
    scenario = 'free';
    roundCounter = 0;
    recordedInputs.length = 0;

    const res = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: {
        messages: [
          { role: 'user', content: '你好' },
          { role: 'assistant', content: '你好，有什么可以帮您？' },
          { role: 'user', content: '帮我分析下日常怎么省钱' }
        ],
        sentAt: '2026-12-03T22:10:00+08:00'
      }
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      reply: '你好！我可以帮你查账、分析消费和设定记账草稿。',
      usedTools: []
    });
    expect(recordedInputs[0]?.instructions).toContain('2026-12-03');
    expect(recordedInputs[0]?.instructions).toContain('餐饮');
    expect(recordedInputs[0]?.input).toHaveLength(3);
  });

  it('工具循环正确透传 reasoning 与 function_call_output 并返回真实 M2/M4 数据', async () => {
    scenario = 'tools';
    roundCounter = 0;
    recordedInputs.length = 0;

    const res = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: {
        messages: [{ role: 'user', content: '最近花钱多吗，预算怎么样？' }],
        sentAt: '2026-12-03T22:10:00+08:00'
      }
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      reply: '你 2026 年 12 月共支出 ¥45.00，总预算 ¥2000.00，目前处于 normal 状态。',
      usedTools: ['query_stats', 'get_budgets']
    });
    expect(recordedInputs).toHaveLength(2);
    const secondInput = recordedInputs[1]?.input ?? [];
    expect(secondInput.some((item) => (item as { type?: string }).type === 'reasoning')).toBe(true);
    const outputs = secondInput.filter(
      (item): item is { type: 'function_call_output'; call_id: string; output: string } =>
        (item as { type?: string }).type === 'function_call_output'
    );
    expect(outputs).toHaveLength(2);
    expect(outputs[0]?.output).toContain('"expenseYuan":"45.00"');
    expect(outputs[1]?.output).toContain('"amountYuan":"2000.00"');
  });

  it('支持对话内调用 create_capture_draft 生成草稿但不直接入库', async () => {
    scenario = 'capture';
    roundCounter = 0;
    const beforeCount = (db.prepare('SELECT COUNT(*) AS cnt FROM transactions').get() as { cnt: number }).cnt;

    const res = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: {
        messages: [{ role: 'user', content: '刚买喜茶花了 24.5 元，帮我记一笔' }],
        sentAt: '2026-12-03T22:10:00+08:00'
      }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.usedTools).toEqual(['create_capture_draft']);
    expect(body.drafts).toHaveLength(1);
    expect(body.drafts[0]).toMatchObject({ amount: 24.5, merchant: '喜茶', direction: 'expense' });
    const afterCount = (db.prepare('SELECT COUNT(*) AS cnt FROM transactions').get() as { cnt: number }).cnt;
    expect(afterCount).toBe(beforeCount);
  });

  it('单轮收集的草稿总数上限为 20 条', async () => {
    scenario = 'many_drafts';
    roundCounter = 0;

    const res = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: {
        messages: [{ role: 'user', content: '帮我记 25 笔' }],
        sentAt: '2026-12-03T22:10:00+08:00'
      }
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().drafts).toHaveLength(20);
  });

  it('工具参数 JSON 异常时返回结构化错误给模型，超工具轮次上限触发无工具汇总', async () => {
    scenario = 'bad_args';
    roundCounter = 0;
    recordedInputs.length = 0;
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [{ role: 'user', content: '查一下' }] }
    });
    expect(res1.statusCode).toBe(200);
    const toolOut = recordedInputs[1]?.input.find(
      (i) => (i as { type?: string }).type === 'function_call_output'
    ) as { output: string } | undefined;
    expect(toolOut?.output).toContain('"ok":false');

    scenario = 'max_rounds';
    roundCounter = 0;
    recordedInputs.length = 0;
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [{ role: 'user', content: '看看记账天数' }] }
    });
    expect(res2.statusCode).toBe(200);
    expect(res2.json().reply).toBe('已达到最大工具轮次，直接汇总回复。');
    expect(recordedInputs[recordedInputs.length - 1]?.tools).toBeUndefined();
  });

  it('校验非法请求体与空 output，返回 422 INVALID_ASSISTANT_INPUT 与 502 AI_UPSTREAM_ERROR', async () => {
    const emptyRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [] }
    });
    expect(emptyRes.statusCode).toBe(422);
    expect(emptyRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');

    const lastAssistantRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [{ role: 'assistant', content: 'hi' }] }
    });
    expect(lastAssistantRes.statusCode).toBe(422);
    expect(lastAssistantRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');

    const badSentAtRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [{ role: 'user', content: 'hi' }], sentAt: 'not-a-date' }
    });
    expect(badSentAtRes.statusCode).toBe(422);
    expect(badSentAtRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');

    const badJsonRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      headers: { 'content-type': 'application/json' },
      payload: '{broken-json'
    });
    expect(badJsonRes.statusCode).toBe(422);
    expect(badJsonRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');
    expect(badJsonRes.json().error.field).toBe('body');

    const badMediaRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      headers: { 'content-type': 'text/plain' },
      payload: 'hello'
    });
    expect(badMediaRes.statusCode).toBe(422);
    expect(badMediaRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');
    expect(badMediaRes.json().error.field).toBe('body');

    const oversizedRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ messages: [{ role: 'user', content: 'a'.repeat(1_150_000) }] })
    });
    expect(oversizedRes.statusCode).toBe(413);
    expect(oversizedRes.json().error.code).toBe('INVALID_ASSISTANT_INPUT');
    expect(oversizedRes.json().error.field).toBe('body');

    const emptyModelApp = buildApp({
      config: makeAppConfig(),
      db,
      captureExtractor: makeStubExtractor(),
      assistantClient: {
        async createResponse() {
          return { rawOutput: [], functionCalls: [], outputText: '' };
        }
      }
    });
    try {
      const res = await emptyModelApp.inject({
        method: 'POST',
        url: '/api/assistant/chat',
        payload: { messages: [{ role: 'user', content: 'hi' }] }
      });
      expect(res.statusCode).toBe(502);
      expect(res.json().error.code).toBe('AI_UPSTREAM_ERROR');
    } finally {
      await emptyModelApp.close();
    }
  });

  it('list_transactions 工具支持 keyword 透传汇总与 rawText 回显，并严格隔离其他用户数据', async () => {
    const milkImport = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      payload: {
        version: 1,
        batchId: 'b_ast_milk',
        sentAt: '2026-12-03T15:00:00+08:00',
        records: [
          {
            recordId: 'r_ast_milk_1',
            userId: 'u_001',
            direction: 'expense',
            amount: 18,
            merchant: '喜茶',
            occurredAt: '2026-12-02T15:00:00+08:00',
            chatAt: null,
            rawText: '昨天喝奶茶花了 18 元',
            modality: 'text',
            sourceRef: null,
            confidence: 0.95,
            idempotencyKey: 'k_ast_milk_1'
          }
        ]
      }
    });
    expect(milkImport.statusCode).toBe(201);

    // 写入另一用户 u_other 的账单与预算，确认所有工具严格按 ctx.userId 隔离
    seedDemoUser(db, 'u_other');
    const otherApp = buildApp({
      config: { ...makeAppConfig(), demoUserId: 'u_other' },
      db,
      captureExtractor: makeStubExtractor(),
      assistantClient: stubClient
    });
    try {
      const otherImp = await otherApp.inject({
        method: 'POST',
        url: '/api/transactions/import',
        payload: {
          version: 1,
          batchId: 'b_other_1',
          sentAt: '2026-12-03T16:00:00+08:00',
          records: [
            {
              recordId: 'r_other_1',
              userId: 'u_other',
              direction: 'expense',
              amount: 9999,
              merchant: '喜茶',
              occurredAt: '2026-12-02T16:00:00+08:00',
              chatAt: null,
              rawText: '别人买的奶茶 9999 元',
              modality: 'text',
              sourceRef: null,
              confidence: 0.99,
              idempotencyKey: 'k_other_1'
            }
          ]
        }
      });
      expect(otherImp.statusCode).toBe(201);
      const otherBudget = await otherApp.inject({
        method: 'PUT',
        url: '/api/budgets',
        payload: {
          month: '2026-12',
          scope: 'total',
          categoryId: null,
          amountCents: 888800,
          alertThresholds: [80]
        }
      });
      expect(otherBudget.statusCode).toBe(200);
    } finally {
      await otherApp.close();
    }

    const ctx = {
      db,
      userId: 'u_001',
      sentAt: '2026-12-03T22:15:00+08:00',
      captureExtractor: makeStubExtractor(),
      collectedDrafts: []
    };

    const hit = JSON.parse(
      await executeAssistantTool('list_transactions', JSON.stringify({ keyword: '奶茶', entryType: 'all' }), ctx)
    );
    expect(hit.meta.isEmpty).toBe(false);
    expect(hit.filter.keyword).toBe('奶茶');
    expect(hit.summary).toMatchObject({ count: 1, expenseCents: 1800, expenseYuan: '18.00' });
    expect(hit.items).toHaveLength(1);
    expect(hit.items[0]).toMatchObject({
      merchant: '喜茶',
      rawText: '昨天喝奶茶花了 18 元',
      rawTextTruncated: false
    });

    const miss = JSON.parse(
      await executeAssistantTool('list_transactions', JSON.stringify({ keyword: '不存在商品', entryType: 'all' }), ctx)
    );
    expect(miss.meta.isEmpty).toBe(true);
    expect(miss.filter.keyword).toBe('不存在商品');

    const stats = JSON.parse(
      await executeAssistantTool('query_stats', JSON.stringify({ dimension: 'month', month: '2026-12' }), ctx)
    );
    expect(stats.summary.expenseCents).toBe(6300);

    const budgets = JSON.parse(
      await executeAssistantTool('get_budgets', JSON.stringify({ month: '2026-12' }), ctx)
    );
    expect(budgets.budgets).toHaveLength(1);
    expect(budgets.budgets[0].amountCents).toBe(200000);
  });

  it('停用类别不出现在系统提示词与 get_categories，历史统计仍可按其 id 查询', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/categories',
      payload: { name: '停用测试类', kind: 'expense', color: '#123456' }
    });
    expect(created.statusCode).toBe(201);
    const categoryId = created.json().id as number;

    db.prepare(
      `INSERT INTO transactions
         (id, user_id, direction, direction_source, amount_cents, merchant, note, occurred_at, occurred_date,
          time_source, chat_at, category_id, category_source, category_confidence, status, source_modality,
          source_ref, anomaly_flag, idempotency_key, created_at, updated_at, entry_type, matched_transaction_id)
       VALUES (?, ?, 'expense', 'explicit', 1234, '停用类别历史商户', '历史记录', '2026-10-15T12:00:00+08:00',
               '2026-10-15', 'explicit', NULL, ?, 'rule', 0.9, 'confirmed', 'text', NULL, 0, ?, ?, ?, 'normal', NULL)`
    ).run(
      'tx_disabled_cat',
      'u_001',
      categoryId,
      'key_tx_disabled_cat',
      '2026-10-15T12:00:00+08:00',
      '2026-10-15T12:00:00+08:00'
    );

    const disabled = await app.inject({
      method: 'PATCH',
      url: `/api/categories/${categoryId}`,
      payload: { isActive: false }
    });
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json().isActive).toBe(false);

    scenario = 'free';
    roundCounter = 0;
    recordedInputs.length = 0;
    const chatRes = await app.inject({
      method: 'POST',
      url: '/api/assistant/chat',
      payload: { messages: [{ role: 'user', content: '你好' }], sentAt: '2026-12-03T22:10:00+08:00' }
    });
    expect(chatRes.statusCode).toBe(200);
    expect(recordedInputs[0]?.instructions).not.toContain('停用测试类');

    const ctx = {
      db,
      userId: 'u_001',
      sentAt: '2026-12-03T22:15:00+08:00',
      captureExtractor: makeStubExtractor(),
      collectedDrafts: []
    };
    const categories = JSON.parse(await executeAssistantTool('get_categories', '{}', ctx));
    expect(categories.categories.some((item: { id: number }) => item.id === categoryId)).toBe(false);

    const stats = JSON.parse(
      await executeAssistantTool(
        'query_stats',
        JSON.stringify({ dimension: 'month', month: '2026-10', categoryIds: [categoryId] }),
        ctx
      )
    );
    expect(stats.summary).toMatchObject({ count: 1, expenseCents: 1234 });
  });

  it('启用 APP_AUTH_TOKEN 时拦截未鉴权请求', async () => {
    const authedApp = buildApp({
      config: makeAppConfig('secret-token'),
      db,
      captureExtractor: makeStubExtractor(),
      assistantClient: stubClient
    });
    try {
      const res = await authedApp.inject({
        method: 'POST',
        url: '/api/assistant/chat',
        payload: { messages: [{ role: 'user', content: 'hi' }] }
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHORIZED');
    } finally {
      await authedApp.close();
    }
  });
});
