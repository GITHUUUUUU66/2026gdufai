import { computed, ref } from 'vue';
import { listTransactions } from '../../api/index';
import { useCategories } from '../../composables/useCategories';
import type { CategoryItem, TransactionItem } from '../../types/contract';
import type { CategorySegment, QuickScope } from './TransactionsQueryToolbar.vue';

export const SOURCE_LABELS: Record<TransactionItem['sourceModality'], string> = {
  text: '文字', voice: '语音', image: '图片',
};

export const ENTRY_LABELS = { normal: '普通收支', refund: '退款', repayment: '还款' } as const;
export const ENTRY_FILTER_LABELS = { all: '全部类型', normal: '仅正常', refund: '退款', repayment: '还款' } as const;

export function formatFilterSummary(
  entryType: keyof typeof ENTRY_FILTER_LABELS,
  categoryId: number | null,
  categories: readonly CategoryItem[],
): string {
  const catName = categoryId === null
    ? '全部类别'
    : (categories.find(c => c.id === categoryId)?.name ?? '已选类别');
  return `${ENTRY_FILTER_LABELS[entryType]} · ${catName}`;
}

export function filterAndSortTransactions(
  items: readonly TransactionItem[],
  query: string,
  quickScope: QuickScope,
  sortMode: 'time' | 'amount',
): TransactionItem[] {
  const q = query.trim().toLowerCase();
  let list = items.filter(tx => {
    if (quickScope === 'expense' && tx.direction !== 'expense') return false;
    if (quickScope === 'income' && tx.direction !== 'income') return false;
    if (quickScope === 'neutral' && (tx.entryType ?? 'normal') === 'normal') return false;
    if (!q) return true;
    return `${tx.merchant ?? ''} ${tx.category?.name ?? ''} ${tx.occurredDate}`.toLowerCase().includes(q);
  });
  return sortMode === 'amount' ? [...list].sort((a, b) => b.amountCents - a.amountCents) : list;
}

export function buildCategorySegments(items: readonly TransactionItem[]): CategorySegment[] {
  const map = new Map<number, { name: string; color: string; count: number }>();
  for (const tx of items) {
    const id = tx.category?.id ?? 0;
    const cur = map.get(id) ?? {
      name: tx.category?.name ?? '未分类',
      color: tx.category?.color ?? 'var(--color-cat-fallback)',
      count: 0,
    };
    cur.count += 1;
    map.set(id, cur);
  }
  const total = Math.max(1, items.length);
  return [...map.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 5)
    .map(([id, v]) => ({ id, ...v, pct: Math.round((v.count / total) * 100) }));
}

export function stepTxId(items: readonly TransactionItem[], currentId: string | null, delta: -1 | 1): string | null {
  if (!items.length) return null;
  const idx = items.findIndex(t => t.id === currentId);
  return items[idx < 0 ? 0 : Math.max(0, Math.min(items.length - 1, idx + delta))]!.id;
}

export function scrollTxCard(id: string | null): void {
  if (id && typeof document !== 'undefined' && typeof document.querySelector === 'function') {
    document.querySelector(`[data-tx-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export function isSlashFocusEvent(e: KeyboardEvent): boolean {
  const tag = (typeof document !== 'undefined' ? (document.activeElement as { tagName?: string } | null)?.tagName : '') ?? '';
  return e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA';
}

export function useTransactionsList(openAccessPanel: () => void, onResetSelection: () => void) {
  const { categories, loadCategories } = useCategories();
  const selectedCategoryId = ref<number | null>(null);
  const selectedEntryType = ref<'all' | 'normal' | 'refund' | 'repayment'>('all');
  const filterOpen = ref(false);
  const items = ref<TransactionItem[]>([]);
  const nextCursor = ref<string | null>(null);
  const hasMore = ref(false);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let latestRequestId = 0;

  const filterSummary = computed(() =>
    formatFilterSummary(selectedEntryType.value, selectedCategoryId.value, categories.value),
  );

  async function fetchList(reset = true): Promise<void> {
    if (!reset && (loading.value || !hasMore.value || nextCursor.value === null)) return;
    const requestId = ++latestRequestId;
    const cursor = reset ? null : nextCursor.value;
    if (reset) {
      items.value = []; nextCursor.value = null; hasMore.value = false;
      onResetSelection();
    }
    loading.value = true; error.value = null;
    try {
      const res = await listTransactions({
        cursor, limit: 10, categoryId: selectedCategoryId.value, entryType: selectedEntryType.value,
      });
      if (requestId !== latestRequestId) return;
      items.value = reset ? res.items : [...items.value, ...res.items];
      nextCursor.value = res.page.nextCursor; hasMore.value = res.page.hasMore;
    } catch (err: unknown) {
      if (requestId !== latestRequestId) return;
      if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
      error.value = err instanceof Error ? err.message : '加载账单失败';
    } finally {
      if (requestId === latestRequestId) loading.value = false;
    }
  }

  return {
    categories, loadCategories, selectedCategoryId, selectedEntryType,
    filterOpen, filterSummary, items, hasMore, loading, error, fetchList,
  };
}
