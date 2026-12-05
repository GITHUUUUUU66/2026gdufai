import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { MOCK_CATEGORIES } from './src/mock/data';
import { mockPatchTransaction, mockVoidTransaction } from './src/mock/edit';
import { mockListTransactions } from './src/mock/db';
import { formatMerchantDisplay } from './src/utils/merchant';
import { parseLocalCaptureText } from './src/utils/local-capture-parser';
import { resolveTimeFilterRange } from './src/components/transactions/tx-query-helpers';
import { createAndromedaTxEngine } from './src/components/cosmos/andromeda-tx-engine';
import { deviceDateKey, deviceDateTimeLocal, deviceNowIso } from './src/utils/datetime';
import ChatInlineDraftCard from './src/components/chat/ChatInlineDraftCard.vue';
import TransactionsView from './src/views/TransactionsView.vue';
import CaptureView from './src/views/CaptureView.vue';
import { allNodes, dispatch, findNode, mountCaptureApp, mountUi, stubCaptureFetch, visibleText } from './test-support/app-renderer';

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), querySelector: vi.fn(() => null) });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('账单明细：统一美化“未知账号”/空商户，多选分类不消失，支持编辑弹窗与匀速星云', async () => {
  expect(formatMerchantDisplay({ merchant: '未知账号', rawText: '中午外卖 25 元', category: { id: 1, name: '餐饮', color: '#F97316' }, direction: 'expense' })).toEqual({ label: '中午外卖', isDefaulted: true });
  expect(formatMerchantDisplay({ merchant: null, rawText: null, category: { id: 2, name: '交通', color: '#3B82F6' }, direction: 'expense' })).toEqual({ label: '交通消费', isDefaulted: true });

  // 时间筛选换算（近7天 / 按日 / 按月 / 按年 / 自定义）
  expect(resolveTimeFilterRange({ mode: 'recent7', date: '2026-11-16', month: '2026-11', year: '2026', from: '2026-11-01', to: '2026-11-10' }, '2026-11-16')).toMatchObject({ from: '2026-11-10', to: '2026-11-16' });
  expect(resolveTimeFilterRange({ mode: 'month', date: '', month: '2026-02', year: '', from: '', to: '' })).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });

  // Mock 编辑与作废校验
  const first = mockListTransactions({ limit: 1 }).items[0]!;
  const origMerchant = first.merchant!;
  const origCents = first.amountCents;
  const patched = mockPatchTransaction(first.id, { merchant: '新测试商户', amountCents: 5500 });
  expect(patched.merchant).toBe('新测试商户');
  expect(patched.amountCents).toBe(5500);
  mockPatchTransaction(first.id, { merchant: origMerchant, amountCents: origCents });
  expect(mockVoidTransaction(first.id).status).toBe('void');
  first.status = 'confirmed';

  // 多选分类后其余分类胶囊仍然常驻可见
  vi.stubEnv('VITE_USE_MOCK', 'true');
  const mounted = mountUi(TransactionsView, {});
  try {
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    const pills = allNodes(mounted.root).filter(n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-pill'));
    const getBarSig = () => allNodes(mounted.root).filter(n => typeof n.props.class === 'string' && n.props.class.includes('corpus-seg')).map(n => JSON.stringify(n.props.style));
    const barBefore = getBarSig();
    expect(barBefore.length).toBeGreaterThan(0);
    expect(pills.length).toBeGreaterThanOrEqual(MOCK_CATEGORIES.length);
    const diningPill = pills.find(p => visibleText(p).includes('餐饮'))!;
    await dispatch(diningPill, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    const pillsAfter = allNodes(mounted.root).filter(n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-pill'));
    expect(pillsAfter.length).toBe(pills.length);
    expect(String(pillsAfter.find(p => visibleText(p).includes('餐饮'))?.props.class)).toContain('is-active');
    expect(getBarSig()).toEqual(barBefore);

    const trafficPill = pillsAfter.find(p => visibleText(p).includes('交通'))!;
    await dispatch(trafficPill, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    const pillsAfterTwo = allNodes(mounted.root).filter(n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-pill'));
    expect(String(pillsAfterTwo.find(p => visibleText(p).includes('餐饮'))?.props.class)).toContain('is-active');
    expect(String(pillsAfterTwo.find(p => visibleText(p).includes('交通'))?.props.class)).toContain('is-active');
    expect(getBarSig()).toEqual(barBefore);

    const resetPill = allNodes(mounted.root).find(n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-reset'))!;
    await dispatch(resetPill, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    const pillsReset = allNodes(mounted.root).filter(n => n.kind === 'button' && typeof n.props.class === 'string' && n.props.class.includes('legend-pill'));
    expect(pillsReset.some(p => String(p.props.class).includes('is-active'))).toBe(false);
    expect(getBarSig()).toEqual(barBefore);
    expect(visibleText(mounted.root)).toContain('交通');

    // 每条普通账单有编辑按钮并能打开编辑弹窗
    const editBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '编辑' && !n.props.disabled)!;
    await dispatch(editBtn, 'click');
    expect(visibleText(mounted.root)).toContain('编辑账单');
  } finally {
    mounted.unmount();
  }

  // 星云匀速自转：hover 不再改动旋转速度或触发视角跳跃
  const rafs: Array<(ts: number) => void> = [];
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    requestAnimationFrame: vi.fn((cb: (ts: number) => void) => { rafs.push(cb); return rafs.length; }),
    cancelAnimationFrame: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const engine = createAndromedaTxEngine({
    getContext: () => null,
    getBoundingClientRect: () => ({ width: 400, height: 300, left: 0, top: 0 }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    clientWidth: 400, clientHeight: 300, width: 400, height: 300,
  } as unknown as HTMLCanvasElement, false, { onSelect: vi.fn(), onHover: vi.fn(), onHudUpdate: vi.fn() });
  expect(() => {
    engine.start();
    engine.setItems([first]);
    engine.setActive(first.id, first.id);
    rafs[0]?.(16);
    engine.stop();
  }).not.toThrow();
});

it('智能记账：输入“中午吃饭花了 20 块”自动解析，5 字段全可编，且支持退回草稿重新编辑', async () => {
  const parsed = parseLocalCaptureText('中午吃饭花了 20 块', '2026-11-16');
  expect(parsed).toMatchObject({ amount: 20, direction: 'expense', occurredAt: '2026-11-16T12:00:00+08:00' });

  vi.stubEnv('VITE_USE_MOCK', 'true');
  const ui = mountUi(CaptureView, {});
  try {
    await dispatch(findNode(ui.root, 'cap-raw'), 'input', '中午吃饭花了 20 块');
    const form = allNodes(ui.root).find(n => n.kind === 'form')!;
    await dispatch(form, 'submit');
    await nextTick();
    expect(findNode(ui.root, 'draft-amount-0').value).toBe('20');
    expect(findNode(ui.root, 'draft-raw-0').value).toBe('中午吃饭花了 20 块');

    // 修改 rawText 字段生效
    await dispatch(findNode(ui.root, 'draft-raw-0'), 'input', '中午食堂吃饭 20 元');
    expect(findNode(ui.root, 'draft-raw-0').value).toBe('中午食堂吃饭 20 元');
  } finally {
    ui.unmount();
  }

  // 真实模式下被 rejected 的草稿支持带回原内容重新编辑
  vi.stubEnv('VITE_USE_MOCK', 'false');
  stubCaptureFetch(vi.fn(async (_url, init) => {
    const batch = JSON.parse(String(init?.body)) as { batchId: string; records: Array<{ recordId: string }> };
    return Response.json({
      batchId: batch.batchId,
      results: batch.records.map(r => ({
        recordId: r.recordId, status: 'rejected', transactionId: null, direction: 'expense',
        occurredAt: null, category: null, confidence: null,
        feedback: [{ field: 'amount', code: 'MISSING_AMOUNT', severity: 'blocking' }],
      })),
    });
  }));
  const cap = await mountCaptureApp();
  try {
    cap.view.value!.acceptDrafts([{
      rawText: '被退回测试记账', amount: null, merchant: '小卖部', direction: 'expense',
      occurredAt: '2026-11-16T12:00:00+08:00', modality: 'text', sourceRef: null, confidence: null,
    }]);
    await nextTick();
    const submitBtn = allNodes(cap.root).find(n => n.kind === 'button' && visibleText(n).includes('确认并提交'))!;
    await dispatch(submitBtn, 'click');
    expect(visibleText(cap.root)).toContain('已退回（可重新编辑）');

    const reeditBtn = allNodes(cap.root).find(n => n.kind === 'button' && visibleText(n).includes('带回原内容重新编辑'))!;
    expect(reeditBtn.props.disabled).toBe(false);
    await dispatch(reeditBtn, 'click');
    expect(visibleText(cap.root)).toContain('待确认草稿');
    expect(findNode(cap.root, 'draft-merchant-0').value).toBe('小卖部');
    expect(findNode(cap.root, 'draft-raw-0').value).toBe('被退回测试记账');
    const resetBtn = allNodes(cap.root).find(n => n.kind === 'button' && visibleText(n).trim() === '重新填写');
    if (resetBtn) await dispatch(resetBtn, 'click');
  } finally {
    cap.unmount();
  }
});

it('发生日期默认使用主设备日期，文本解析与对话草稿同步适配', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T11:30:00+08:00'));
  vi.stubEnv('VITE_USE_MOCK', 'true');
  try {
    expect(deviceDateKey()).toBe('2026-12-04');
    expect(deviceDateTimeLocal()).toBe('2026-12-04T11:30');
    expect(deviceNowIso()).toBe('2026-12-04T11:30:00+08:00');

    const ui = mountUi(CaptureView, {});
    try {
      expect(findNode(ui.root, 'cap-time').value).toBe('2026-12-04T11:30');
      await dispatch(findNode(ui.root, 'cap-raw'), 'input', '买咖啡 25 块');
      await dispatch(allNodes(ui.root).find(n => n.kind === 'form')!, 'submit');
      await nextTick();
      expect(findNode(ui.root, 'draft-time-0').value).toBe('2026-12-04T11:30:00');
    } finally {
      ui.unmount();
    }

    const inline = mountUi(ChatInlineDraftCard, {
      drafts: [{ rawText: '瑞幸咖啡 18 元', amount: 18, merchant: '瑞幸', occurredAt: null, direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null }],
    });
    try {
      const dtInput = allNodes(inline.root).find(n => n.kind === 'input' && n.props.type === 'datetime-local')!;
      expect(dtInput.value).toBe('2026-12-04T11:30');
    } finally {
      inline.unmount();
    }
  } finally {
    vi.useRealTimers();
  }
});

it('核对台编辑或作废已入库账单后即时刷新对应草稿行', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'true');
  const cap = await mountCaptureApp();
  const settle = async () => { await new Promise(r => setTimeout(r, 0)); await nextTick(); };
  try {
    cap.view.value!.acceptDrafts([{
      rawText: '虚构编辑刷新账单', amount: 33, merchant: '刷新前商户', direction: 'expense',
      occurredAt: '2026-11-16T12:00:00+08:00', modality: 'text', sourceRef: null, confidence: null,
    }]);
    await nextTick();
    const click = async (label: string) => dispatch(allNodes(cap.root).find(n => n.kind === 'button' && visibleText(n).includes(label))!, 'click');
    await click('确认并提交');
    expect(visibleText(cap.root)).toContain('已入库');
    expect(findNode(cap.root, 'draft-merchant-0').value).toBe('刷新前商户');

    await click('修改已入库账单');
    await dispatch(findNode(cap.root, 'tx-edit-merchant'), 'input', '刷新后商户');
    await dispatch(allNodes(cap.root).find(n => n.kind === 'form')!, 'submit');
    await settle();
    expect(findNode(cap.root, 'draft-merchant-0').value).toBe('刷新后商户');
    expect(visibleText(cap.root)).toContain('已修改账单');

    await click('修改已入库账单');
    await click('作废此账单');
    await click('确认作废');
    await settle();
    expect(visibleText(cap.root)).toContain('该账单已作废');
  } finally {
    cap.unmount();
  }
});
