import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import AssistantCard from './src/components/AssistantCard.vue';
import CaptureView from './src/views/CaptureView.vue';
import BudgetView from './src/views/BudgetView.vue';
import { resetCategories } from './src/composables/useCategories';
import { resetCaptureForAccountSwitch, useCaptureFlow } from './src/composables/useCaptureFlow';
import { parseMarkdown, sanitizeHref } from './src/utils/markdown';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

beforeEach(() => {
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  resetCategories();
  resetCaptureForAccountSwitch();
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('parseMarkdown 支持标题、加粗、列表、表格、代码块并过滤危险链接协议', () => {
  expect(sanitizeHref('javascript:alert(1)')).toBeNull();
  expect(sanitizeHref('data:text/html,hi')).toBeNull();
  expect(sanitizeHref('/transactions')).toBe('/transactions');
  expect(sanitizeHref('https://example.com/a')).toBe('https://example.com/a');

  const md = [
    '### 本月消费分析',
    '',
    '共支出 **¥42.50**，包含 `餐饮` 与 *交通*。',
    '',
    '- 餐饮：¥30.00',
    '- [详情](/transactions)',
    '- [xss](javascript:alert(1))',
    '',
    '| 类别 | 金额 |',
    '| --- | --- |',
    '| 餐饮 | ¥30.00 |',
    '',
    '```json',
    '{"total":42.5}',
    '```',
  ].join('\n');
  const blocks = parseMarkdown(md);
  expect(blocks.map(b => b.kind)).toEqual(['heading', 'paragraph', 'list', 'table', 'code']);
});

it('AssistantCard 渲染助手与内联草稿上方 Markdown（零 ** 原码），同时保持用户消息纯文本', () => {
  const mounted = mountUi(AssistantCard, {
    message: {
      id: 'm_md',
      role: 'assistant',
      kind: 'drafts',
      text: '已识别：\n- 金额：**¥25.00**（`餐饮`）\n- [查看账单](/transactions)',
      drafts: [
        { rawText: '咖啡 25', amount: 25, merchant: '星河咖啡', occurredAt: '2026-12-06T12:00:00+08:00', direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null },
      ],
    },
  });
  try {
    expect(allNodes(mounted.root).some(n => n.kind === 'strong' && visibleText(n).includes('¥25.00'))).toBe(true);
    expect(allNodes(mounted.root).some(n => n.kind === 'ul')).toBe(true);
    expect(allNodes(mounted.root).some(n => n.kind === 'code' && visibleText(n).includes('餐饮'))).toBe(true);
    expect(visibleText(mounted.root)).not.toContain('**');
  } finally {
    mounted.unmount();
  }

  const userMounted = mountUi(AssistantCard, {
    message: { id: 'm_user', role: 'user', kind: 'text', text: '我输入了 **原样文本**' },
  });
  try {
    expect(allNodes(userMounted.root).some(n => n.kind === 'strong')).toBe(false);
    expect(visibleText(userMounted.root)).toContain('**原样文本**');
  } finally {
    userMounted.unmount();
  }
});

it('CaptureView：同路由外部 prepare() 自动切到草稿卡，且留空金额但选方向/填商户仍解析金额', async () => {
  const mounted = mountUi(CaptureView, {});
  try {
    await dispatch(findNode(mounted.root, 'cap-raw'), 'input', '中午吃饭花了 20 块');
    await dispatch(findNode(mounted.root, 'cap-merchant'), 'input', '手工食堂');
    const dirSelect = findNode(mounted.root, 'cap-dir');
    for (const option of dirSelect.options) option.selected = option.value === 'income';
    await dispatch(dirSelect, 'change');
    const form = allNodes(mounted.root).find(n => n.kind === 'form')!;
    await dispatch(form, 'submit');
    await nextTick();
    expect(findNode(mounted.root, 'draft-amount-0').value).toBe('20');
    expect(findNode(mounted.root, 'draft-merchant-0').value).toBe('手工食堂');
    const draftDir = findNode(mounted.root, 'draft-direction-0');
    expect(draftDir.options[draftDir.selectedIndex]?.value).toBe('income');
  } finally {
    mounted.unmount();
  }

  resetCaptureForAccountSwitch();
  const mountedEmpty = mountUi(CaptureView, {});
  try {
    expect(allNodes(mountedEmpty.root).some(n => n.props.id === 'cap-raw')).toBe(true);
    useCaptureFlow().prepare([
      { rawText: '咖啡 18', amount: 18, merchant: '月光咖啡', occurredAt: '2026-12-06T12:00:00+08:00', direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null },
    ]);
    await nextTick();
    expect(allNodes(mountedEmpty.root).some(n => n.props.id === 'cap-raw')).toBe(false);
    expect(findNode(mountedEmpty.root, 'draft-amount-0').value).toBe('18');
  } finally {
    mountedEmpty.unmount();
  }
});

it('BudgetView 移除 dialog :open 混用并启用小屏纵向滚动保护', () => {
  const budgetCode = readFileSync(join(process.cwd(), 'src/views/BudgetView.vue'), 'utf8');
  expect(budgetCode).not.toContain(':open="dialogOpen"');
  expect(budgetCode).toContain('overflow-y: auto');
  const mounted = mountUi(BudgetView, {});
  mounted.unmount();
});
