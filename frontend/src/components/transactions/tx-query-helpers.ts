import { computed, ref } from 'vue';
import { listTransactions } from '../../api/index';
import { useCategories } from '../../composables/useCategories';
import type { CategoryItem, TransactionItem, TransactionSummary } from '../../types/contract';
import { deviceDateKey, recent7Keys } from '../../utils/datetime';
import { formatMerchantDisplay } from '../../utils/merchant';
import type { CategorySegment, QuickScope } from './TransactionsQueryToolbar.vue';

export type SortMode = 'time_desc' | 'amount_desc' | 'time_asc' | 'amount_asc';
export type TimeFilterMode = 'all' | 'recent7' | 'day' | 'month' | 'year' | 'custom';
export interface TimeFilterState {
  mode: TimeFilterMode;
  date: string;
  month: string;
  year: string;
  from: string;
  to: string;
}

export const SOURCE_LABELS: Record<TransactionItem['sourceModality'], string> = { text: '文字', voice: '语音', image: '图片' };
export const ENTRY_LABELS = { normal: '普通收支', refund: '退款', repayment: '还款', loan: '贷款到账' } as const;
export const ENTRY_FILTER_LABELS = { all: '全部类型', normal: '仅正常', refund: '退款', repayment: '还款', loan: '贷款到账' } as const;
export const SORT_LABELS: Record<SortMode, string> = {
  time_desc: '时间 ↓', amount_desc: '金额 ↓', time_asc: '时间 ↑', amount_asc: '金额 ↑',
};
const SORT_ORDER: SortMode[] = ['time_desc', 'amount_desc', 'time_asc', 'amount_asc'];
export const nextSortMode = (cur: SortMode): SortMode => SORT_ORDER[(SORT_ORDER.indexOf(cur) + 1) % SORT_ORDER.length]!;

export function createDefaultTimeFilter(anchor = deviceDateKey()): TimeFilterState {
  return { mode: 'all', date: anchor, month: anchor.slice(0, 7), year: anchor.slice(0, 4), from: anchor, to: anchor };
}

export function resolveTimeFilterRange(
  state: TimeFilterState,
  anchor = deviceDateKey(),
): { from: string | null; to: string | null; label: string; error: string | null } {
  if (state.mode === 'all') return { from: null, to: null, label: '全部时间', error: null };
  if (state.mode === 'recent7') {
    const keys = recent7Keys(anchor);
    return { from: keys[0] ?? anchor, to: keys.at(-1) ?? anchor, label: '近 7 天', error: null };
  }
  if (state.mode === 'day') {
    return /^\d{4}-\d{2}-\d{2}$/.test(state.date)
      ? { from: state.date, to: state.date, label: state.date, error: null }
      : { from: null, to: null, label: '按日', error: '请选择有效日期' };
  }
  if (state.mode === 'month') {
    if (!/^\d{4}-\d{2}$/.test(state.month)) return { from: null, to: null, label: '按月', error: '请选择有效月份' };
    const [y, m] = state.month.split('-').map(Number);
    const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
    return { from: `${state.month}-01`, to: `${state.month}-${String(last).padStart(2, '0')}`, label: state.month, error: null };
  }
  if (state.mode === 'year') {
    return /^\d{4}$/.test(state.year)
      ? { from: `${state.year}-01-01`, to: `${state.year}-12-31`, label: `${state.year} 年`, error: null }
      : { from: null, to: null, label: '按年', error: '请输入有效年份' };
  }
  if (!state.from || !state.to || state.from > state.to) {
    return { from: null, to: null, label: '自定义', error: '开始日期不能晚于结束日期' };
  }
  return { from: state.from, to: state.to, label: `${state.from} ~ ${state.to}`, error: null };
}

export function formatFilterSummary(
  entryType: keyof typeof ENTRY_FILTER_LABELS,
  categoryIds: readonly number[],
  categories: readonly CategoryItem[],
  timeLabel = '全部时间',
): string {
  const catName = categoryIds.length === 0
    ? '全部类别'
    : categoryIds.length === 1
      ? (categories.find(c => c.id === categoryIds[0])?.name ?? '已选类别')
      : `已选 ${categoryIds.length} 个分类`;
  return `${ENTRY_FILTER_LABELS[entryType]} · ${catName}${timeLabel !== '全部时间' ? ` · ${timeLabel}` : ''}`;
}

export function filterAndSortTransactions(
  items: readonly TransactionItem[],
  query: string,
  quickScope: QuickScope,
  sortMode: SortMode,
  selectedCategoryIds: readonly number[] = [],
): TransactionItem[] {
  const q = query.trim().toLowerCase();
  const catSet = selectedCategoryIds.length > 0 ? new Set(selectedCategoryIds) : null;
  const list = items.filter(tx => {
    if (catSet && !catSet.has(tx.category?.id ?? -1)) return false;
    if (quickScope === 'expense' && tx.direction !== 'expense') return false;
    if (quickScope === 'income' && tx.direction !== 'income') return false;
    if (quickScope === 'neutral' && (tx.entryType ?? 'normal') === 'normal') return false;
    if (!q) return true;
    const display = formatMerchantDisplay(tx).label;
    return `${display} ${tx.rawText ?? ''} ${tx.category?.name ?? ''} ${tx.occurredDate}`.toLowerCase().includes(q);
  });
  return [...list].sort((a, b) => {
    if (sortMode === 'amount_desc') return b.amountCents - a.amountCents;
    if (sortMode === 'amount_asc') return a.amountCents - b.amountCents;
    if (sortMode === 'time_asc') return a.occurredAt.localeCompare(b.occurredAt);
    return b.occurredAt.localeCompare(a.occurredAt);
  });
}

export function buildCategorySegments(categories: readonly CategoryItem[], items: readonly TransactionItem[]): CategorySegment[] {
  const counts = new Map<number, number>();
  for (const tx of items) {
    if (tx.category?.id) counts.set(tx.category.id, (counts.get(tx.category.id) ?? 0) + 1);
  }
  const activeCats = categories.filter(c => c.isActive);
  const baseList: CategorySegment[] = activeCats.map(c => ({
    id: c.id, name: c.name, color: c.color, count: counts.get(c.id) ?? 0, pct: 0,
  }));
  if (baseList.length === 0) {
    for (const tx of items) {
      if (tx.category && !baseList.some(b => b.id === tx.category!.id)) {
        baseList.push({ id: tx.category.id, name: tx.category.name, color: tx.category.color, count: counts.get(tx.category.id) ?? 0, pct: 0 });
      }
    }
  }
  const total = Math.max(1, items.length);
  for (const seg of baseList) seg.pct = Math.round((seg.count / total) * 100);
  return baseList;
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
  const selectedCategoryIds = ref<number[]>([]);
  const selectedEntryType = ref<'all' | 'normal' | 'refund' | 'repayment' | 'loan'>('all');
  const keyword = ref('');
  const timeFilter = ref<TimeFilterState>(createDefaultTimeFilter());
  const filterOpen = ref(false);
  const items = ref<TransactionItem[]>([]);
  const summary = ref<TransactionSummary>({ count: 0, expenseCents: 0, incomeCents: 0 });
  const segmentItems = ref<TransactionItem[]>([]);
  const nextCursor = ref<string | null>(null);
  const hasMore = ref(false);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let latestRequestId = 0;
  let segmentScopeKey = '';

  const timeRange = computed(() => resolveTimeFilterRange(timeFilter.value));
  const filterSummary = computed(() =>
    formatFilterSummary(selectedEntryType.value, selectedCategoryIds.value, categories.value, timeRange.value.label),
  );
  const scopeKey = () => `${selectedEntryType.value}|${timeRange.value.from ?? ''}|${timeRange.value.to ?? ''}`;

  async function fetchList(reset = true, refreshSegments = false): Promise<void> {
    if (!reset && (loading.value || !hasMore.value || nextCursor.value === null)) return;
    if (timeRange.value.error) { error.value = timeRange.value.error; return; }
    if (refreshSegments) segmentScopeKey = '';
    const requestId = ++latestRequestId;
    const cursor = reset ? null : nextCursor.value;
    if (reset) { items.value = []; nextCursor.value = null; hasMore.value = false; onResetSelection(); }
    loading.value = true; error.value = null;
    try {
      const catId = selectedCategoryIds.value.length === 1 ? selectedCategoryIds.value[0]! : null;
      const categoryIds = selectedCategoryIds.value.length >= 2 ? [...selectedCategoryIds.value] : undefined;
      const limit = selectedCategoryIds.value.length >= 2 ? 50 : 10;
      const res = await listTransactions({ cursor, limit, categoryId: catId, categoryIds, keyword: keyword.value, entryType: selectedEntryType.value, from: timeRange.value.from, to: timeRange.value.to });
      if (requestId !== latestRequestId) return;
      summary.value = res.summary;
      items.value = reset ? res.items : [...items.value, ...res.items];
      nextCursor.value = res.page.nextCursor; hasMore.value = res.page.hasMore;
      const curScope = scopeKey();
      if (selectedCategoryIds.value.length === 0) {
        segmentItems.value = items.value; segmentScopeKey = curScope;
      } else if (segmentScopeKey !== curScope) {
        try {
          const baseRes = await listTransactions({ cursor: null, limit: 10, categoryId: null, entryType: selectedEntryType.value, from: timeRange.value.from, to: timeRange.value.to });
          if (requestId === latestRequestId) { segmentItems.value = baseRes.items; segmentScopeKey = curScope; }
        } catch { /* keep primary list intact if baseline fails */ }
      }
    } catch (err: unknown) {
      if (requestId !== latestRequestId) return;
      if ((err as { code?: unknown })?.code === 'UNAUTHORIZED') openAccessPanel();
      error.value = err instanceof Error ? err.message : '加载账单失败';
    } finally { if (requestId === latestRequestId) loading.value = false; }
  }

  return { categories, loadCategories, selectedCategoryIds, selectedEntryType, keyword, timeFilter, timeRange, filterOpen, filterSummary, items, summary, segmentItems, hasMore, loading, error, fetchList };
}
