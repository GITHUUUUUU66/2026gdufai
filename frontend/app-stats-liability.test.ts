import { afterEach, expect, it, vi } from 'vitest';
import { getLiabilityBalance } from './src/api/index';
import { mockLiabilityBalance } from './src/mock/liability';
import { storeTransactions } from './src/mock/store';
import StatsLiabilityCard from './src/components/StatsLiabilityCard.vue';
import { mountUi, visibleText } from './test-support/app-renderer';

vi.mock('./src/api/index', async importOriginal => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getLiabilityBalance: vi.fn(),
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const MOCK_NOW = new Date('2026-12-06T10:00:00+08:00');

it('mock 负债余额只统计未结清本金，并按贷款/借款拆分', () => {
  const empty = mockLiabilityBalance(MOCK_NOW);
  expect(empty).toMatchObject({ totalCents: 0, loanCents: 0, borrowingCents: 0, openLoanCount: 0, openBorrowingCount: 0 });
  expect(empty.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/u);

  storeTransactions.push({
    id: 'tx-test-borrowing',
    direction: 'income',
    amountCents: 50000,
    merchant: '朋友借款',
    occurredAt: '2026-12-01T09:00:00+08:00',
    occurredDate: '2026-12-01',
    category: { id: 16, name: '借款', color: '#0EA5E9', icon: 'bank' },
    categoryConfidence: 0.9,
    sourceModality: 'text',
    sourceRef: null,
    status: 'confirmed',
    anomalyFlag: false,
    entryType: 'loan',
  });
  try {
    expect(mockLiabilityBalance(MOCK_NOW)).toMatchObject({ totalCents: 50000, loanCents: 0, borrowingCents: 50000, openLoanCount: 0, openBorrowingCount: 1 });
  } finally {
    storeTransactions.pop();
  }
});

it('负债卡片有余额时展示总额与构成，无余额时展示零态文案', async () => {
  vi.mocked(getLiabilityBalance).mockResolvedValue({
    totalCents: 110000, loanCents: 60000, borrowingCents: 50000, openLoanCount: 1, openBorrowingCount: 1, asOf: '2026-12-06',
  });
  const first = mountUi(StatsLiabilityCard);
  await vi.waitFor(() => expect(visibleText(first.root)).toContain('¥1100.00'));
  expect(visibleText(first.root)).toContain('贷款 ¥600.00 · 借款 ¥500.00');
  expect(visibleText(first.root)).toContain('2 笔未结清');
  first.unmount();

  vi.mocked(getLiabilityBalance).mockResolvedValue({
    totalCents: 0, loanCents: 0, borrowingCents: 0, openLoanCount: 0, openBorrowingCount: 0, asOf: '2026-12-06',
  });
  const second = mountUi(StatsLiabilityCard);
  await vi.waitFor(() => expect(visibleText(second.root)).toContain('¥0.00 · 无未结清负债'));
  second.unmount();
});
