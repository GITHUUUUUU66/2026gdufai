import { expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { importBatch, listTransactions } from './src/api/index';
import ChatInlineDraftCard from './src/components/chat/ChatInlineDraftCard.vue';
import { useCaptureFlow } from './src/composables/useCaptureFlow';
import { mockListTransactions } from './src/mock/db';
import { mockGetRecordingProgress } from './src/mock/stats';
import { allNodes, dispatch, mountCaptureApp, mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  listTransactions: vi.fn(),
  importBatch: vi.fn(),
  getRecordingProgress: vi.fn(async () => mockGetRecordingProgress()),
}));
vi.mock('./src/composables/useCaptureFlow', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/composables/useCaptureFlow')>()),
  useCaptureFlow: vi.fn(),
}));

it('发现同日后续页的相同账单，须再次确认才发送入库请求', async () => {
  const page = mockListTransactions({ limit: 1 });
  const transaction = page.items[0]!;
  const { amountCents, occurredAt, occurredDate, direction, merchant } = transaction;
  vi.mocked(listTransactions)
    .mockResolvedValueOnce({ ...page, items: [{ ...transaction, amountCents: amountCents + 1 }], page: { limit: 100, hasMore: true, nextCursor: 'next' } })
    .mockResolvedValueOnce({ ...page, page: { limit: 100, hasMore: false, nextCursor: null } });
  const confirm = vi.fn(async () => {});
  const flow = {
    snapshot: ref({
      phase: 'draft',
      records: [{ record: { recordId: 'example', amount: amountCents / 100, occurredAt, direction, merchant, rawText: '虚构账单' }, result: null }],
    }),
    canPrepare: ref(true), inputError: ref(null), confirm,
  };
  vi.mocked(useCaptureFlow).mockReturnValue(flow as unknown as ReturnType<typeof useCaptureFlow>);
  const ui = await mountCaptureApp();
  try {
    const click = (label: string) => dispatch(allNodes(ui.root).find(node => node.kind === 'button' && visibleText(node).includes(label))!, 'click');
    await click('确认并提交');
    expect(confirm).not.toHaveBeenCalled();
    expect(listTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next', from: occurredDate, to: occurredDate }), expect.any(AbortSignal));
    expect(visibleText(ui.root)).toContain('可能已入账');
    await click('仍然提交');
    expect(confirm).toHaveBeenCalledOnce();
  } finally {
    ui.unmount();
  }
});

it('聊天内联草稿命中同商户同日同额账单时先提示，仍然入库才发送请求', async () => {
  const page = mockListTransactions({ limit: 20 });
  const transaction = page.items.find(item => item.merchant && item.direction)!;
  vi.mocked(listTransactions).mockResolvedValue({
    ...page, items: [transaction], page: { limit: 100, hasMore: false, nextCursor: null },
  });
  vi.mocked(importBatch).mockResolvedValue({
    batchId: 'b_inline_dup',
    results: [{
      recordId: 'r_chat_local_0', status: 'confirmed', transactionId: 'tx_inline_dup',
      direction: transaction.direction, occurredAt: transaction.occurredAt,
      category: null, confidence: null, feedback: [],
    }],
  });
  const ui = mountUi(ChatInlineDraftCard, {
    drafts: [{
      rawText: '虚构重复账单', amount: transaction.amountCents / 100, merchant: transaction.merchant,
      occurredAt: transaction.occurredAt, direction: transaction.direction,
      confidence: null, modality: 'text', sourceRef: null,
    }],
  });
  try {
    const button = (label: string) => allNodes(ui.root).find(node => node.kind === 'button' && visibleText(node).includes(label))!;
    await dispatch(button('确认入库'), 'click');
    expect(importBatch).not.toHaveBeenCalled();
    expect(visibleText(ui.root)).toContain('可能已入账');
    await dispatch(button('仍然入库'), 'click');
    expect(importBatch).toHaveBeenCalledOnce();
    expect(visibleText(ui.root)).toContain('已入库');
  } finally {
    ui.unmount();
  }
});
