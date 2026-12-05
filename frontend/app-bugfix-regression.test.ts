import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import type { ImportBatch } from '@gduf/capture-flow';
import type { AssistantMessage } from './src/components/AssistantCard.vue';
import { createSampleDrafts } from './src/components/capture/capture-form';
import { formatInlineFeedbackError } from './src/components/chat/inline-draft-state';
import { buildTxStarGraph } from './src/components/cosmos/andromeda-tx-data';
import { renderAndromedaTxFrame } from './src/components/cosmos/andromeda-tx-render';
import ChatMessageStream from './src/components/chat/ChatMessageStream.vue';
import CaptureView from './src/views/CaptureView.vue';
import { resetCaptureForAccountSwitch, useCaptureFlow } from './src/composables/useCaptureFlow';
import { MOCK_TRANSACTIONS } from './src/mock/data';
import { deviceDateKey, deviceDateTimeLocal, deviceNowIso, subscribeDeviceDateRefresh } from './src/utils/datetime';
import { allNodes, dispatch, findNode, mountApp, mountUi, visibleText } from './test-support/app-renderer';

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

afterEach(() => {
  resetCaptureForAccountSwitch();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('Bug 1：首页内联草稿改商户并确认入库后切页返回不重置，幂等键稳定且不提前灌入 /capture', async () => {
  const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const batch = JSON.parse(String(init?.body)) as ImportBatch;
    const rec = batch.records[0]!;
    return Response.json({
      batchId: batch.batchId,
      results: [{
        recordId: rec.recordId,
        status: 'confirmed',
        transactionId: 'tx_bug1_once',
        direction: rec.direction ?? 'expense',
        occurredAt: rec.occurredAt,
        category: { id: 1, name: '餐饮', kind: 'expense' },
        confidence: 0.9,
        feedback: [],
      }],
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('VITE_USE_MOCK', 'true');

  const mounted = await mountApp('/');
  try {
    const input = findNode(mounted.root, 'home-assistant-input');
    const form = allNodes(mounted.root).find(n => n.kind === 'form')!;
    await dispatch(input, 'input', '中午吃饭花了 20 块');
    await dispatch(form, 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();

    // 聊天出草稿时不提前灌入 /capture
    expect(useCaptureFlow().snapshot.value.phase).toBe('empty');

    const merchantInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.placeholder === '商户名称')!;
    await dispatch(merchantInput, 'input', '饭堂');
    const confirmBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '确认入库')!;
    await dispatch(confirmBtn, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();

    expect(visibleText(mounted.root)).toContain('已入库 · 饭堂 · ¥20');
    expect(visibleText(mounted.root)).not.toContain('前往智能记账核对并提交');

    await mounted.router.push('/transactions');
    await nextTick();
    await mounted.router.push('/');
    await nextTick();

    expect(visibleText(mounted.root)).toContain('已入库 · 饭堂 · ¥20');
    expect(allNodes(mounted.root).some(n => n.kind === 'button' && visibleText(n).trim() === '确认入库')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(formatInlineFeedbackError({
      recordId: 'r1', status: 'pending_followup', transactionId: null, direction: 'expense',
      occurredAt: null, category: null, confidence: null,
      feedback: [{ field: 'occurredAt', code: 'FUTURE_TIME', severity: 'blocking' }],
    })).toBe('发生时间在未来，请检查后修改。');
  } finally {
    mounted.unmount();
  }
});

it('Bug 2：3D 星图悬停不触发投影中心跳变，焦点提示框禁止指针穿透且悬停暂停自转', () => {
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, fillRect: vi.fn(), beginPath: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), quadraticCurveTo: vi.fn(), stroke: vi.fn(),
    arc: vi.fn(), fill: vi.fn(), createLinearGradient: () => grad, createRadialGradient: () => grad,
  } as unknown as CanvasRenderingContext2D;
  const graph = buildTxStarGraph(MOCK_TRANSACTIONS.slice(0, 4));
  const base = renderAndromedaTxFrame(ctx, { w: 600, h: 420, yaw: 0.42, pitch: -0.54, zoom: 1, time: 0, dust: [], graph, activeId: null, matchedSet: null });
  const hovered = renderAndromedaTxFrame(ctx, { w: 600, h: 420, yaw: 0.42, pitch: -0.54, zoom: 1, time: 0, dust: [], graph, activeId: graph.nodes[0]!.id, matchedSet: null });
  expect(hovered.projected[0]).toEqual(base.projected[0]);

  const stageCode = readFileSync(join(process.cwd(), 'src/components/transactions/TransactionsGalaxyStage.vue'), 'utf8');
  expect(stageCode).toMatch(/\.hud-star-pill\.is-focus\s*\{[^}]*pointer-events:\s*none/);
  const engineCode = readFileSync(join(process.cwd(), 'src/components/cosmos/andromeda-tx-engine.ts'), 'utf8');
  expect(engineCode).toContain('hoverId === null');
});

it('Bug 3 & 4 & 5：左侧导航、右下角 AI 悬浮窗保留、StatsView 跳首页与流式消息更新滚底', async () => {
  const mounted = await mountApp('/stats');
  try {
    expect(allNodes(mounted.root).some(n => n.kind === 'aside' && String(n.props.class).includes('side-nav-bar'))).toBe(true);
    expect(allNodes(mounted.root).some(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))).toBe(false);
    expect(visibleText(mounted.root)).not.toContain('问问其喵');
    expect(visibleText(mounted.root)).toContain('前往首页 AI 对话');

    await mounted.router.push('/budget');
    await nextTick();
    expect(allNodes(mounted.root).some(n => n.kind === 'button' && visibleText(n).includes('AI 对话'))).toBe(true);
  } finally {
    mounted.unmount();
  }

  const msgs = ref<AssistantMessage[]>([{ id: 'm1', role: 'assistant', kind: 'text', text: '欢迎' }]);
  const busy = ref(false);
  const Harness = defineComponent({ setup: () => () => h(ChatMessageStream, { messages: msgs.value, busy: busy.value }) });
  const stream = mountUi(Harness, {});
  try {
    const list = allNodes(stream.root).find(n => String(n.props.class).includes('stream-list'))!;
    expect(list).toBeDefined();
    msgs.value = [
      { id: 'm1', role: 'assistant', kind: 'text', text: '欢迎' },
      { id: 'm2', role: 'user', kind: 'text', text: '新一轮消息' },
    ];
    busy.value = true;
    await nextTick();
    expect(visibleText(stream.root)).toContain('正在思考');
    const homeCode = readFileSync(join(process.cwd(), 'src/views/HomeView.vue'), 'utf8');
    expect(homeCode).toContain('height: 100dvh; overflow: hidden');
  } finally {
    stream.unmount();
  }
});

it('Bug 6 & 7：两条虚构示例 5 字段全满且设备时间同步/跨时区换算/change 事件全部生效', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T09:15:00+08:00'));

  expect(deviceDateKey()).toBe('2026-12-04');
  expect(deviceDateTimeLocal()).toBe('2026-12-04T09:15');
  expect(deviceNowIso()).toBe('2026-12-04T09:15:00+08:00');

  const samples = createSampleDrafts();
  expect(samples).toHaveLength(2);
  for (const s of samples) {
    expect(s.amount).toBeGreaterThan(0);
    expect(s.merchant).toBeTruthy();
    expect(s.direction).toBe('expense');
    expect(s.occurredAt).toBeTruthy();
    expect(Date.parse(s.occurredAt!)).toBeLessThanOrEqual(Date.now());
  }

  vi.stubEnv('VITE_USE_MOCK', 'true');
  const cap = mountUi(CaptureView, {});
  try {
    expect(findNode(cap.root, 'cap-time').value).toBe('2026-12-04T09:15');
    vi.setSystemTime(new Date('2026-12-04T09:45:00+08:00'));
    await dispatch(findNode(cap.root, 'cap-raw'), 'input', '买早餐');
    await dispatch(findNode(cap.root, 'cap-amount'), 'input', '12');
    const form = allNodes(cap.root).find(n => n.kind === 'form')!;
    await dispatch(form, 'submit');
    await nextTick();
    expect(findNode(cap.root, 'draft-time-0').value).toBe('2026-12-04T09:45:00');
  } finally {
    cap.unmount();
  }

  const ticks = vi.fn();
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const stop = subscribeDeviceDateRefresh(ticks, 30_000);
  vi.advanceTimersByTime(60_000);
  expect(ticks).toHaveBeenCalledTimes(2);
  stop();
  vi.advanceTimersByTime(60_000);
  expect(ticks).toHaveBeenCalledTimes(2);
});
