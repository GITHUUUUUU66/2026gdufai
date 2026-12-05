import { afterEach, expect, it, vi } from 'vitest';
import { request } from './src/api/request';
import { importBatch } from './src/api/index';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([
  ['成功响应坏 JSON', () => new Response('not-json', { status: 200 }), 'INVALID_RESPONSE'],
  ['成功响应形状错误', () => Response.json([]), 'INVALID_RESPONSE'],
  ['无业务码 HTTP 错误', () => Response.json({ message: 'gateway' }, { status: 503 }), 'HTTP_ERROR'],
  ['无 JSON HTTP 错误', () => new Response('gateway', { status: 502 }), 'HTTP_ERROR'],
] as const)('%s 使用客户端错误码，不能伪造 INVALID_BATCH', async (_name, response, code) => {
  vi.stubGlobal('fetch', vi.fn(async () => response()));
  await expect(request('/api/demo')).rejects.toMatchObject({ code });
});

it('204 空响应直接返回，不按 JSON 解析报 INVALID_RESPONSE', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
  await expect(request('/api/categories/14')).resolves.toBeUndefined();
});

it('请求被取消时保留 AbortError，不伪装成网络失败', async () => {
  const abortError = new DOMException('aborted', 'AbortError');
  vi.stubGlobal('fetch', vi.fn(async () => { throw abortError; }));
  const controller = new AbortController();
  controller.abort();
  await expect(request('/api/demo', { signal: controller.signal })).rejects.toBe(abortError);
});

it('无请求体的预算删除不声明 JSON 请求体', async () => {
  const client = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', client);

  await request('/api/budgets/14', { method: 'DELETE' });

  const headers = new Headers(client.mock.calls[0]?.[1].headers);
  expect(headers.has('Content-Type')).toBe(false);
});

it('M2 真正返回 INVALID_BATCH 时保留其业务码和字段', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: {
    code: 'INVALID_BATCH', message: '缺少发送时间', field: 'sentAt',
  } }, { status: 400 })));
  await expect(request('/api/transactions/import')).rejects.toMatchObject({ code: 'INVALID_BATCH', field: 'sentAt' });
});

it.each(['INVALID_UPLOAD', 'INVALID_CAPTURE_INPUT', 'CAPTURE_EMPTY_RECOGNITION', 'AI_UPSTREAM_ERROR'] as const)(
  '保留 M1 捕获相关业务码 %s',
  async (code) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: {
      code, message: '捕获失败',
    } }, { status: 422 })));
    await expect(request('/api/capture/extract')).rejects.toMatchObject({ code });
  },
);

it('入站响应缺少 results 时返回客户端 INVALID_RESPONSE', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ batchId: 'demo' })));
  await expect(importBatch({ version: 1, batchId: 'demo', sentAt: '2026-11-19T09:00:00+08:00', records: [] }))
    .rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
});
