import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { getCategories, getStats } from './src/api/index';
import { createAssistantChat } from './src/composables/useAssistantChat';
import { MOCK_CATEGORIES } from './src/mock/data';
import { mockGetStats } from './src/mock/stats';
import { allNodes, dispatch, findNode, mountApp, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  getStats: vi.fn(),
}));

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.mocked(getCategories).mockResolvedValue(MOCK_CATEGORIES);
  vi.mocked(getStats).mockResolvedValue(mockGetStats({ dimension: 'month', month: '2026-11' }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('P4：二级页渲染悬浮触发按钮，展开/收起（hidden 保活）与 Escape 关闭，首页隐藏悬浮窗', async () => {
  const winListeners: Record<string, ((e: unknown) => void)[]> = {};
  vi.stubGlobal('window', {
    addEventListener: vi.fn((type: string, cb: (e: unknown) => void) => { (winListeners[type] ??= []).push(cb); }),
    removeEventListener: vi.fn(),
  });
  const mounted = await mountApp('/');
  try {
    // 首页本身就是 ChatGPT 对话台，不再叠加重复悬浮窗
    expect(allNodes(mounted.root).some(n => n.props.id === 'assistant-float-dialog')).toBe(false);

    await mounted.router.push('/budget');
    await nextTick();
    const dialog = findNode(mounted.root, 'assistant-float-dialog');
    expect(dialog.props.hidden).toBe(true);

    const trigger = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))!;
    expect(trigger).toBeDefined();
    await dispatch(trigger, 'click');
    expect(dialog.props.hidden).toBe(false);
    expect(visibleText(dialog)).toContain('问问 AI');
    expect(visibleText(dialog)).not.toContain('问问其喵');
    expect(findNode(dialog, 'assistant-float-input')).toBeDefined();

    for (const cb of winListeners.keydown ?? []) cb({ key: 'Escape' });
    await nextTick();
    expect(dialog.props.hidden).toBe(true);

    const trigger2 = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))!;
    await dispatch(trigger2, 'click');
    expect(dialog.props.hidden).toBe(false);
    const closeBtn = allNodes(dialog).find(n => n.kind === 'button' && visibleText(n).trim() === '收起')!;
    await dispatch(closeBtn, 'click');
    expect(dialog.props.hidden).toBe(true);
  } finally {
    mounted.unmount();
  }
});

it('P4：悬浮窗口对话状态跨路由无缝保留，进入 /assistant 自动回首页并保留同会话内容', async () => {
  const mounted = await mountApp('/transactions');
  try {
    const trigger = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))!;
    await dispatch(trigger, 'click');

    const floatDialog = findNode(mounted.root, 'assistant-float-dialog');
    expect(allNodes(floatDialog).some(n => n.kind === 'a' && visibleText(n).includes('新窗口'))).toBe(false);

    const input = findNode(floatDialog, 'assistant-float-input');
    const form = allNodes(floatDialog).find(n => n.kind === 'form')!;
    await dispatch(input, 'input', '上个月吃饭花了多少？');
    await dispatch(form, 'submit');
    await settle();
    expect(visibleText(floatDialog)).toContain('上个月餐饮支出为');

    await mounted.router.push('/budget');
    await nextTick();
    expect(visibleText(findNode(mounted.root, 'assistant-float-dialog'))).toContain('上个月餐饮支出为');

    await mounted.router.push('/assistant');
    await nextTick();
    expect(mounted.router.currentRoute.value.path).toBe('/');
    expect(allNodes(mounted.root).some(n => n.props.id === 'assistant-float-dialog')).toBe(false);
    expect(allNodes(mounted.root).some(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))).toBe(false);
    expect(visibleText(mounted.root)).toContain('上个月餐饮支出为');
  } finally {
    mounted.unmount();
  }
});

it('切号时 resetAll 清空全部线程与当前消息', () => {
  const chat = createAssistantChat(() => {});
  chat.newThread();
  expect(chat.sessions.value.length).toBe(2);
  chat.resetAll();
  expect(chat.sessions.value).toHaveLength(1);
  expect(chat.messages.value).toHaveLength(1);
  expect(chat.activeSessionId.value).toBe(chat.sessions.value[0]!.id);
});

it('P4：清空会话后，未完成的查账结果不会写回新一轮对话', async () => {
  let resolveStats!: (value: Awaited<ReturnType<typeof getStats>>) => void;
  vi.mocked(getStats).mockImplementation(() => new Promise(resolve => { resolveStats = resolve; }));
  const chat = createAssistantChat(() => {});
  const pending = chat.send('本月花了多少？');
  chat.reset();
  await new Promise(resolve => setTimeout(resolve, 0));
  resolveStats(mockGetStats({ dimension: 'month', month: '2026-11' }));
  await pending;
  expect(chat.messages.value).toHaveLength(1);
  expect(chat.messages.value[0]?.id).toBe('welcome');
});

it('P4 新增与改造源码满足 <= 185 行及零 fetch/外链/v-html 门禁', () => {
  const files = [
    'src/App.vue',
    'src/components/AppNav.vue',
    'src/components/AssistantFloatWindow.vue',
    'src/composables/useAssistantChat.ts',
    'src/components/chat/ChatComposer.vue',
    'src/components/chat/ChatMessageStream.vue',
    'src/components/chat/ChatInlineDraftCard.vue',
    'src/components/chat/inline-draft-state.ts',
  ];
  for (const rel of files) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code.split('\n').length, rel).toBeLessThanOrEqual(185);
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toContain('v-html');
    expect(code, rel).not.toContain('innerHTML');
    expect(code, rel).not.toMatch(/https?:\/\//);
  }
});
