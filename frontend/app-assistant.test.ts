import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, provide } from 'vue';
import type { CaptureDraft } from '@gduf/capture-flow';
import { getCategories, getStats, listTransactions } from './src/api/index';
import { sendAssistantChat } from './src/api/assistant';
import { recognize } from './src/api/capture';
import { MOCK_CATEGORIES } from './src/mock/data';
import { mockGetStats } from './src/mock/stats';
import HomeView from './src/views/HomeView.vue';
import { assistantChatKey, buildChatHistory, clampChatContent, createAssistantChat, mergeCaptionIntoDrafts } from './src/composables/useAssistantChat';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  getStats: vi.fn(),
  listTransactions: vi.fn(),
}));

vi.mock('./src/api/assistant', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/assistant')>()),
  sendAssistantChat: vi.fn(),
}));

vi.mock('./src/api/capture', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/capture')>()),
  recognize: vi.fn(),
  uploadCaptureFile: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  vi.mocked(getCategories).mockResolvedValue(MOCK_CATEGORIES);
  vi.mocked(getStats).mockResolvedValue(mockGetStats({ dimension: 'month', month: '2026-11' }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('发送给后端的历史消息按 1000 字符截断', () => {
  const long = '字'.repeat(1500);
  expect(clampChatContent(long)).toHaveLength(1000);
  const emoji = '😀'.repeat(800);
  const clampedEmoji = clampChatContent(emoji);
  expect(clampedEmoji.length).toBeLessThanOrEqual(1000);
  expect(clampedEmoji.endsWith('\uD83D')).toBe(false);
  const history = buildChatHistory([
    { id: 'm1', role: 'assistant', kind: 'answer', text: long },
  ]);
  expect(history).toHaveLength(1);
  expect(history[0]!.content).toHaveLength(1000);
});

it('自然语言查账走 planLedgerQuery：类别走 getStats，商品词走 listTransactions(keyword)', async () => {
  vi.mocked(listTransactions).mockResolvedValue({
    filter: { categoryId: null, from: null, to: null, direction: null, entryType: 'all', keyword: '奶茶' },
    summary: { count: 2, expenseCents: 3300, incomeCents: 0 },
    items: [],
    page: { limit: 5, hasMore: false, nextCursor: null },
    meta: { unit: 'cent', isEmpty: false },
  });
  const mounted = mountUi(HomeView, {});
  try {
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    expect(getStats).not.toHaveBeenCalled();

    const input = findNode(mounted.root, 'home-assistant-input');
    await dispatch(input, 'input', '上个月吃饭花了多少？');
    await dispatch(form, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(getCategories).toHaveBeenCalled();
    expect(getStats).toHaveBeenCalled();
    expect(visibleText(mounted.root)).toContain('上个月餐饮支出为');

    await dispatch(findNode(mounted.root, 'home-assistant-input'), 'input', '这个月买奶茶花了多少钱？');
    await dispatch(allNodes(mounted.root).find(node => node.kind === 'form')!, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(listTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '奶茶', entryType: 'all', direction: 'expense' }),
      expect.any(AbortSignal),
    );
    expect(visibleText(mounted.root)).toContain('¥33.00');
  } finally {
    mounted.unmount();
  }
});

it('快捷问句 Chips 可触发查询，且遇到 401 错误时触发 openAccessPanel 并渲染提示', async () => {
  const openAccessPanel = vi.fn();
  const authErr = Object.assign(new Error('请核对令牌'), { code: 'UNAUTHORIZED' });
  vi.mocked(getCategories).mockRejectedValueOnce(authErr);

  const Harness = defineComponent({
    setup() {
      provide('openAccessPanel', openAccessPanel);
      return () => h(HomeView);
    },
  });
  const mounted = mountUi(Harness, {});
  try {
    const chip = allNodes(mounted.root).find(node => node.kind === 'button' && visibleText(node).includes('本月花了多少？'))!;
    await dispatch(chip, 'click');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(openAccessPanel).toHaveBeenCalledTimes(1);
    expect(visibleText(mounted.root)).toContain('请核对令牌');
  } finally {
    mounted.unmount();
  }
});

it('真实模式（VITE_USE_MOCK=false）走 sendAssistantChat 多轮自由对话并支持草稿生成与 401 处理', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  const openAccessPanel = vi.fn();
  vi.mocked(sendAssistantChat)
    .mockResolvedValueOnce({
      reply: '你最近餐饮占比偏高，建议把每周奶茶预算控制在 80 元以内。',
      usedTools: ['query_stats', 'get_budgets'],
    })
    .mockResolvedValueOnce({
      reply: '已生成咖啡草稿，请前往智能记账核对。',
      usedTools: ['create_capture_draft'],
      drafts: [{
        amount: 18,
        merchant: '瑞幸',
        occurredAt: null,
        direction: 'expense',
        confidence: 0.9,
        rawText: '刚买瑞幸 18 元',
        modality: 'text',
        sourceRef: null,
      }],
    })
    .mockRejectedValueOnce(Object.assign(new Error('请核对令牌'), { code: 'UNAUTHORIZED' }));

  const Harness = defineComponent({
    setup() {
      provide('openAccessPanel', openAccessPanel);
      return () => h(HomeView);
    },
  });
  const mounted = mountUi(Harness, {});
  try {
    const captureModeBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '识别记账');
    const queryModeBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '查账对话');
    expect(captureModeBtn).toBeUndefined();
    expect(queryModeBtn).toBeUndefined();

    const input = findNode(mounted.root, 'home-assistant-input');
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;

    await dispatch(input, 'input', '我最近消费是不是太高了，有没有省钱建议？');
    await dispatch(form, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(getStats).not.toHaveBeenCalled();
    expect(sendAssistantChat).toHaveBeenNthCalledWith(
      1,
      [{ role: 'user', content: '我最近消费是不是太高了，有没有省钱建议？' }],
      expect.any(AbortSignal),
    );
    expect(visibleText(mounted.root)).toContain('餐饮占比偏高');

    await dispatch(findNode(mounted.root, 'home-assistant-input'), 'input', '顺便帮我记一笔刚买瑞幸 18 元');
    await dispatch(allNodes(mounted.root).find(node => node.kind === 'form')!, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(sendAssistantChat).toHaveBeenNthCalledWith(
      2,
      [
        { role: 'user', content: '我最近消费是不是太高了，有没有省钱建议？' },
        { role: 'assistant', content: '你最近餐饮占比偏高，建议把每周奶茶预算控制在 80 元以内。' },
        { role: 'user', content: '顺便帮我记一笔刚买瑞幸 18 元' },
      ],
      expect.any(AbortSignal),
    );
    expect(visibleText(mounted.root)).toContain('前往智能记账核对并提交');

    await dispatch(findNode(mounted.root, 'home-assistant-input'), 'input', '再查一下');
    await dispatch(allNodes(mounted.root).find(node => node.kind === 'form')!, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(openAccessPanel).toHaveBeenCalledTimes(1);
    expect(visibleText(mounted.root)).toContain('请核对令牌');
  } finally {
    mounted.unmount();
  }
});

it('附件说明合并进识别草稿 rawText，其它识别字段保持不变', () => {
  const drafts: CaptureDraft[] = [{
    rawText: '小票合计 38.50', amount: 38.5, merchant: null, occurredAt: null,
    direction: 'expense', confidence: 0.7, modality: 'image', sourceRef: null,
  }];
  const merged = mergeCaptionIntoDrafts(drafts, '  这是午饭  ');
  expect(merged[0]!.rawText).toBe('小票合计 38.50\n补充说明：这是午饭');
  expect(merged[0]).toMatchObject({ amount: 38.5, merchant: null, direction: 'expense', modality: 'image', confidence: 0.7 });
  expect(drafts[0]!.rawText).toBe('小票合计 38.50');
  expect(mergeCaptionIntoDrafts(drafts, '   ')).toBe(drafts);
});

it('HomeView、AssistantCard 与 api/assistant 满足 <= 185 行及静态安全门禁', () => {
  for (const rel of ['src/views/HomeView.vue', 'src/components/AssistantCard.vue', 'src/api/assistant.ts']) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code.split('\n').length, rel).toBeLessThanOrEqual(185);
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toContain('v-html');
  }
});

it('首页共享会话处于 capture 时，发送仍走查账而不是识别记账', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.mocked(sendAssistantChat).mockResolvedValue({ reply: '本月支出 ¥100.00', usedTools: [] });
  const chat = createAssistantChat(vi.fn());
  chat.mode.value = 'capture';
  const Harness = defineComponent({
    setup() {
      provide('openAccessPanel', vi.fn());
      provide(assistantChatKey, chat);
      return () => h(HomeView);
    },
  });
  const mounted = mountUi(Harness, {});
  try {
    const input = findNode(mounted.root, 'home-assistant-input');
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(input, 'input', '本月花了多少？');
    await dispatch(form, 'submit');
    await new Promise(resolve => setTimeout(resolve, 0));
    await nextTick();

    expect(sendAssistantChat).toHaveBeenCalledTimes(1);
    expect(recognize).not.toHaveBeenCalled();
    expect(visibleText(mounted.root)).toContain('本月支出');
  } finally {
    mounted.unmount();
  }
});
