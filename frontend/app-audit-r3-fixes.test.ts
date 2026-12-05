import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import type { CaptureSnapshot } from '@gduf/capture-flow';
import { getCategories, listTransactions } from './src/api/index';
import { createCaptureFlow } from './src/composables/useCaptureFlow';
import { resetCategories, useCategories } from './src/composables/useCategories';
import { resetAuthSessionForTest, useAuthSession } from './src/composables/useAuthSession';
import { mergeCaptionIntoDrafts } from './src/composables/useAssistantChat';
import { mockMonthlyAudit } from './src/mock/audit';
import { mockImportBatch } from './src/mock/import';
import { storeTransactions } from './src/mock/store';
import ChatInlineDraftCard from './src/components/chat/ChatInlineDraftCard.vue';
import { allNodes, dispatch, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getCategories: vi.fn(),
  listTransactions: vi.fn(),
}));

async function settle(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), querySelector: vi.fn(() => null) });
  resetCategories();
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('useCategories: resetCategories 丢弃过期在途响应，且 loadCategories(true) 不复用旧在途请求', async () => {
  const first = Promise.withResolvers<Awaited<ReturnType<typeof getCategories>>>();
  const second = Promise.withResolvers<Awaited<ReturnType<typeof getCategories>>>();
  vi.mocked(getCategories)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);

  const { categories, loadCategories } = useCategories();
  const p1 = loadCategories();
  resetCategories();
  const p2 = loadCategories(true);
  expect(getCategories).toHaveBeenCalledTimes(2);

  first.resolve([{ id: 99, name: '旧账号类别', kind: 'expense', color: '#000', icon: 'x', isPreset: false, isActive: true }]);
  await p1;
  expect(categories.value).toEqual([]);

  const fresh = [{ id: 1, name: '餐饮', kind: 'expense' as const, color: '#f97316', icon: 'u', isPreset: true, isActive: true }];
  second.resolve(fresh);
  await p2;
  expect(categories.value).toEqual(fresh);
});

it('createCaptureFlow: 同批追问 update 不回滚已修改的已入库行，且 submitting 切号丢弃旧回执', async () => {
  let seq = 0;
  const deferred = Promise.withResolvers<unknown>();
  let secondBatch: { batchId: string; records: Array<{ recordId: string }> } | null = null;
  const importMock = vi.fn()
    .mockImplementationOnce(async (batch: { batchId: string; records: Array<{ recordId: string }> }) => ({
      batchId: batch.batchId,
      results: [
        { recordId: batch.records[0]!.recordId, status: 'confirmed', transactionId: 'tx_c1', direction: 'expense', occurredAt: '2026-12-05T10:00:00+08:00', category: { id: 1, name: '餐饮', kind: 'expense' }, confidence: 0.9, feedback: [] },
        { recordId: batch.records[1]!.recordId, status: 'pending_followup', transactionId: null, direction: 'expense', occurredAt: '2026-12-05T11:00:00+08:00', category: null, confidence: 0.8, feedback: [{ field: 'amount', code: 'MISSING_AMOUNT', severity: 'blocking' }] },
      ],
    }))
    .mockImplementationOnce(async (batch: { batchId: string; records: Array<{ recordId: string }> }) => {
      secondBatch = batch;
      return deferred.promise;
    });

  const flow = createCaptureFlow({
    importBatch: importMock,
    newId: () => `id${++seq}`,
    isMock: () => false,
    now: () => '2026-12-05T12:00:00+08:00',
  });
  let currentUser = 'u_alice';
  let currentSession = 'sess_alice';
  flow.setContextProvider(() => ({ sessionId: currentSession, userId: currentUser, sentAt: '2026-12-05T12:00:00+08:00', chatAt: null }));

  expect(flow.prepare([
    { rawText: '早餐 10 元', amount: 10, merchant: '旧早餐店', occurredAt: '2026-12-05T10:00:00+08:00', direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null },
    { rawText: '打车', amount: null, merchant: '测试打车', occurredAt: '2026-12-05T11:00:00+08:00', direction: 'expense', confidence: 0.8, modality: 'text', sourceRef: null },
  ])).toBe(true);
  await flow.confirm();
  expect(flow.snapshot.value.phase).toBe('pending_followup');

  flow.patchConfirmed({
    id: 'tx_c1', direction: 'expense', amountCents: 1850, merchant: '新早餐店',
    occurredAt: '2026-12-05T10:00:00+08:00', occurredDate: '2026-12-05',
    category: { id: 1, name: '餐饮', kind: 'expense' }, updatedAt: '2026-12-05T12:05:00+08:00',
  });
  expect(flow.snapshot.value.records[0]!.record.merchant).toBe('新早餐店');

  // 补充第 2 条追问字段触发 snapshot = projectSnapshot()，第 1 条已入库修改不得被回滚
  expect(flow.update(flow.snapshot.value.records[1]!.record.recordId, { amount: 28 })).toBe(true);
  const patchedRow = flow.snapshot.value.records[0]!;
  expect(patchedRow.record.merchant).toBe('新早餐店');
  expect(patchedRow.record.amount).toBe(18.5);

  flow.markVoided('tx_c1');
  expect(flow.voidedIds.value.has('tx_c1')).toBe(true);

  // submitting 阶段切号：立即清空快照，晚到的旧回执不得写回新账号视图
  const submittingPromise = flow.confirm();
  expect(flow.snapshot.value.phase).toBe('submitting');
  await Promise.resolve();
  expect(secondBatch).not.toBeNull();
  currentUser = 'u_bob';
  currentSession = 'sess_bob';
  flow.resetForAccountSwitch();
  expect(flow.snapshot.value).toEqual<CaptureSnapshot>({ phase: 'empty', sessionId: null, batchId: null, records: [], error: null });

  deferred.resolve({
    batchId: secondBatch!.batchId,
    results: [{ recordId: secondBatch!.records[0]!.recordId, status: 'confirmed', transactionId: 'tx_c2', direction: 'expense', occurredAt: '2026-12-05T11:00:00+08:00', category: null, confidence: 0.9, feedback: [] }],
  });
  await submittingPromise;
  expect(flow.snapshot.value.phase).toBe('empty');
  expect(flow.snapshot.value.records).toEqual([]);
});

it('ChatInlineDraftCard: 多行并发查重互不覆盖，编辑字段后自动清除该行重复提醒', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.mocked(getCategories).mockResolvedValue([]);
  vi.mocked(listTransactions).mockImplementation(async (q) => ({
    filter: { categoryId: null, categoryIds: null, from: q?.from ?? null, to: q?.to ?? null, direction: null, entryType: 'all', keyword: null },
    summary: { expenseCents: 3000, incomeCents: 0, count: 2 },
    items: [
      { id: 'tx_m0', direction: 'expense', amountCents: 1000, merchant: '甲商户', occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05', category: null, categoryConfidence: null, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false },
      { id: 'tx_m1', direction: 'expense', amountCents: 2000, merchant: '乙商户', occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05', category: null, categoryConfidence: null, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false },
    ],
    page: { limit: 100, hasMore: false, nextCursor: null },
    meta: { unit: 'cent', isEmpty: false },
  }));

  const mounted = mountUi(ChatInlineDraftCard, {
    messageId: 'msg_multi',
    drafts: [
      { rawText: '甲商户 10', amount: 10, merchant: '甲商户', occurredAt: '2026-12-05T12:00:00+08:00', direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null },
      { rawText: '乙商户 20', amount: 20, merchant: '乙商户', occurredAt: '2026-12-05T12:00:00+08:00', direction: 'expense', confidence: 0.9, modality: 'text', sourceRef: null },
    ],
  });
  try {
    await settle();
    const confirmBtns = allNodes(mounted.root).filter(n => n.kind === 'button' && visibleText(n).includes('确认入库'));
    expect(confirmBtns).toHaveLength(2);
    await Promise.all([dispatch(confirmBtns[0]!, 'click'), dispatch(confirmBtns[1]!, 'click')]);
    await settle();

    const text = visibleText(mounted.root);
    expect(text).toContain('甲商户');
    expect(text).toContain('乙商户');
    expect(allNodes(mounted.root).filter(n => n.kind === 'button' && visibleText(n).includes('仍然入库'))).toHaveLength(2);

    // 修改第 0 行商户后，只清除第 0 行重复提醒并恢复第 0 行「确认入库」按钮，第 1 行保留
    const merchantInputs = allNodes(mounted.root).filter(n => n.kind === 'input' && n.props.placeholder === '商户名称');
    await dispatch(merchantInputs[0]!, 'input', '新商户');
    expect(allNodes(mounted.root).filter(n => n.kind === 'button' && visibleText(n).includes('仍然入库'))).toHaveLength(1);
    expect(allNodes(mounted.root).filter(n => n.kind === 'button' && visibleText(n).includes('确认入库'))).toHaveLength(1);
  } finally {
    mounted.unmount();
  }
});

it('mock 同毫秒退款账单号唯一、mockMonthlyAudit 排除错位方向与 mergeCaptionIntoDrafts 幂等', async () => {
  const res = await mockImportBatch({
    version: 1,
    batchId: 'b_refund_seq',
    sentAt: '2026-11-16T15:00:00+08:00',
    records: [
      { recordId: 'rr1', userId: 'u_001', direction: 'income', amount: 12, merchant: '退款A', occurredAt: '2026-11-16T15:00:00+08:00', chatAt: null, rawText: '退款A 12元', modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: 'k_rr1' },
      { recordId: 'rr2', userId: 'u_001', direction: 'income', amount: 15, merchant: '退款B', occurredAt: '2026-11-16T15:01:00+08:00', chatAt: null, rawText: '退款B 15元', modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: 'k_rr2' },
    ],
  });
  // 首轮均返回 missing original，次轮兜底中性入库
  const res2 = await mockImportBatch({
    version: 1,
    batchId: 'b_refund_seq_2',
    sentAt: '2026-11-16T15:02:00+08:00',
    records: [
      { recordId: 'rr1', userId: 'u_001', direction: 'income', amount: 12, merchant: '退款A', occurredAt: '2026-11-16T15:00:00+08:00', chatAt: null, rawText: '退款A 12元', modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: 'k_rr1' },
      { recordId: 'rr2', userId: 'u_001', direction: 'income', amount: 15, merchant: '退款B', occurredAt: '2026-11-16T15:01:00+08:00', chatAt: null, rawText: '退款B 15元', modality: 'text', sourceRef: null, confidence: 0.9, idempotencyKey: 'k_rr2' },
    ],
  });
  expect(res.results.every(r => r.status === 'pending_followup')).toBe(true);
  expect(res2.results[0]!.transactionId).not.toBeNull();
  expect(res2.results[1]!.transactionId).not.toBeNull();
  expect(res2.results[0]!.transactionId).not.toBe(res2.results[1]!.transactionId);

  // direction 与类别 kind 不匹配时不污染空月状态
  storeTransactions.push({
    id: 'tx_mismatch_audit', direction: 'expense', amountCents: 5000, merchant: '脏类别',
    occurredAt: '2026-07-10T10:00:00+08:00', occurredDate: '2026-07-10',
    category: { id: 9, name: '工资', color: '#22C55E', icon: 'wallet' },
    categoryConfidence: 0.9, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false,
  });
  try {
    expect(mockMonthlyAudit('2026-07', new Date('2026-12-05T00:00:00+08:00')).status).toBe('empty_month');
  } finally {
    for (;;) {
      const targetIdx = storeTransactions.findIndex(t => t.id === 'tx_mismatch_audit' || t.id === res2.results[0]!.transactionId || t.id === res2.results[1]!.transactionId);
      if (targetIdx < 0) break;
      storeTransactions.splice(targetIdx, 1);
    }
  }

  const baseDraft = [{ amount: 20, merchant: '小票', occurredAt: null, direction: 'expense' as const, confidence: 0.9, rawText: '小票合计 20', modality: 'image' as const, sourceRef: null }];
  const once = mergeCaptionIntoDrafts(baseDraft, '晚餐');
  const twice = mergeCaptionIntoDrafts(once, '晚餐');
  expect(twice[0]!.rawText).toBe('小票合计 20\n补充说明：晚餐');
});

it('useAuthSession: Cookie 注销接口返回 401 时 loginWithToken 仍可成功切入令牌会话', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  resetAuthSessionForTest();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/auth/login')) {
      return Response.json({
        user: { id: 'u_alice', username: 'alice', nickname: 'Alice', role: 'admin', createdAt: '2026-12-05T10:00:00+08:00' },
        sessionId: 'sess_expired',
      });
    }
    if (url.endsWith('/api/auth/logout')) {
      return Response.json({ error: { code: 'UNAUTHORIZED', message: '会话已失效' } }, { status: 401 });
    }
    if (url.endsWith('/api/categories')) {
      return Response.json([]);
    }
    throw new Error(`unexpected fetch ${url}`);
  }));

  const auth = useAuthSession();
  expect((await auth.loginWithPassword('alice', 'Password123!')).ok).toBe(true);
  expect(auth.authMode.value).toBe('cookie');

  const res = await auth.loginWithToken('valid-token');
  expect(res).toEqual({ ok: true });
  expect(auth.authMode.value).toBe('token');
  expect(auth.user.value).toBeNull();
  resetAuthSessionForTest();
});

it('ChatInlineDraftCard: 切换消息或草稿列表时自动回收旧 recordId 的 duplicateNotices', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.mocked(getCategories).mockResolvedValue([]);
  vi.mocked(listTransactions).mockResolvedValue({
    filter: { categoryId: null, categoryIds: null, from: null, to: null, direction: null, entryType: 'all', keyword: null },
    summary: { expenseCents: 1800, incomeCents: 0, count: 1 },
    items: [
      { id: 'tx_dup', direction: 'expense', amountCents: 1800, merchant: '星河奶茶', occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05', category: null, categoryConfidence: null, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false },
    ],
    page: { limit: 100, hasMore: false, nextCursor: null },
    meta: { unit: 'cent', isEmpty: false },
  });

  const drafts = [{ rawText: '星河奶茶 18', amount: 18, merchant: '星河奶茶', occurredAt: '2026-12-05T12:00:00+08:00', direction: 'expense' as const, confidence: 0.9, modality: 'text' as const, sourceRef: null }];
  const states1 = [
    { recordId: 'r_msg1_0', idempotencyKey: 'k1', rawText: '星河奶茶 18', amount: '18', merchant: '星河奶茶', occurredAt: '2026-12-05T12:00', occurredAtTouched: true, direction: 'expense' as const, modality: 'text' as const, sourceRef: null, saving: false, error: null, result: null, voided: false },
  ];
  const { h, defineComponent, shallowRef } = await import('vue');
  const currentStates = shallowRef(states1);
  const Host = defineComponent({ render: () => h(ChatInlineDraftCard, { drafts, states: currentStates.value, messageId: 'm_swap' }) });
  const mounted = mountUi(Host, {});
  try {
    await settle();
    await dispatch(allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('确认入库'))!, 'click');
    await settle();
    expect(visibleText(mounted.root)).toContain('这笔可能已入账');

    currentStates.value = [
      { recordId: 'r_msg2_0', idempotencyKey: 'k2', rawText: '全新草稿 30', amount: '30', merchant: '新店', occurredAt: '2026-12-05T13:00', occurredAtTouched: true, direction: 'expense', modality: 'text', sourceRef: null, saving: false, error: null, result: null, voided: false },
    ];
    await nextTick();
    expect(visibleText(mounted.root)).not.toContain('这笔可能已入账');
    expect(visibleText(mounted.root)).toContain('确认入库');
  } finally {
    mounted.unmount();
  }
});

it('useAuthSession: Cookie 注销接口返回网络或 500 异常时拒绝切换令牌/直连并保留原 Cookie 会话', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  resetAuthSessionForTest();
  let failWithNetwork = false;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/auth/login')) {
      return Response.json({
        user: { id: 'u_alice', username: 'alice', nickname: 'Alice', role: 'admin', createdAt: '2026-12-05T10:00:00+08:00' },
        sessionId: 'sess_active',
      });
    }
    if (url.endsWith('/api/auth/logout')) {
      if (failWithNetwork) throw new TypeError('network down');
      return Response.json({ error: { code: 'INTERNAL_ERROR', message: '服务暂不可用' } }, { status: 500 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));

  const auth = useAuthSession();
  expect((await auth.loginWithPassword('alice', 'Password123!')).ok).toBe(true);
  expect(auth.authMode.value).toBe('cookie');

  const tokenRes = await auth.loginWithToken('any-token');
  expect(tokenRes.ok).toBe(false);
  expect(tokenRes.error).toBe('服务暂不可用');
  expect(auth.authMode.value).toBe('cookie');
  expect(auth.authenticated.value).toBe(true);
  expect(auth.user.value?.id).toBe('u_alice');

  failWithNetwork = true;
  const openRes = await auth.connectWithoutToken();
  expect(openRes.ok).toBe(false);
  expect(openRes.error).toBe('网络连接失败，请稍后重试');
  expect(auth.authMode.value).toBe('cookie');
  expect(auth.authenticated.value).toBe(true);
  expect(auth.user.value?.id).toBe('u_alice');
  expect(getCategories).not.toHaveBeenCalled();
  resetAuthSessionForTest();
});

it('ChatInlineDraftCard: 切换消息或草稿列表时中止（abort）旧 recordId 的在途重复检查请求', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.mocked(getCategories).mockResolvedValue([]);
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof listTransactions>>>();
  let capturedSignal: AbortSignal | undefined;
  vi.mocked(listTransactions).mockImplementation(async (_params, signal) => {
    capturedSignal = signal;
    return pending.promise;
  });

  const drafts = [{ rawText: '星河奶茶 18', amount: 18, merchant: '星河奶茶', occurredAt: '2026-12-05T12:00:00+08:00', direction: 'expense' as const, confidence: 0.9, modality: 'text' as const, sourceRef: null }];
  const states1 = [
    { recordId: 'r_abort_1', idempotencyKey: 'k_abort_1', rawText: '星河奶茶 18', amount: '18', merchant: '星河奶茶', occurredAt: '2026-12-05T12:00', occurredAtTouched: true, direction: 'expense' as const, modality: 'text' as const, sourceRef: null, saving: false, error: null, result: null, voided: false },
  ];
  const { h, defineComponent, shallowRef } = await import('vue');
  const currentStates = shallowRef(states1);
  const Host = defineComponent({ render: () => h(ChatInlineDraftCard, { drafts, states: currentStates.value, messageId: 'm_abort' }) });
  const mounted = mountUi(Host, {});
  try {
    await settle();
    const clickTask = dispatch(allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('确认入库'))!, 'click');
    await nextTick();
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal!.aborted).toBe(false);

    currentStates.value = [
      { recordId: 'r_abort_2', idempotencyKey: 'k_abort_2', rawText: '全新草稿 30', amount: '30', merchant: '新店', occurredAt: '2026-12-05T13:00', occurredAtTouched: true, direction: 'expense', modality: 'text', sourceRef: null, saving: false, error: null, result: null, voided: false },
    ];
    await nextTick();
    expect(capturedSignal!.aborted).toBe(true);

    pending.resolve({
      filter: { categoryId: null, categoryIds: null, from: null, to: null, direction: null, entryType: 'all', keyword: null },
      summary: { expenseCents: 1800, incomeCents: 0, count: 1 },
      items: [
        { id: 'tx_dup_aborted', direction: 'expense', amountCents: 1800, merchant: '星河奶茶', occurredAt: '2026-12-05T12:00:00+08:00', occurredDate: '2026-12-05', category: null, categoryConfidence: null, sourceModality: 'text', sourceRef: null, status: 'confirmed', anomalyFlag: false },
      ],
      page: { limit: 100, hasMore: false, nextCursor: null },
      meta: { unit: 'cent', isEmpty: false },
    });
    await clickTask;
    await settle();
    expect(visibleText(mounted.root)).not.toContain('这笔可能已入账');
    expect(visibleText(mounted.root)).toContain('确认入库');
  } finally {
    mounted.unmount();
  }
});
