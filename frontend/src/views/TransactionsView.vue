<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { routerKey } from 'vue-router';
import { getAccessToken } from '../api/access-token';
import { fmtDateTime } from '../utils/datetime';
import { formatMerchantDisplay } from '../utils/merchant';
import AmountText from '../components/AmountText.vue';
import EmptyState from '../components/EmptyState.vue';
import LoadingSkeleton from '../components/LoadingSkeleton.vue';
import TransactionReceipt from '../components/TransactionReceipt.vue';
import TransactionEditDialog from '../components/transactions/TransactionEditDialog.vue';
import TransactionsGalaxyStage from '../components/transactions/TransactionsGalaxyStage.vue';
import TransactionsQueryToolbar, { type QuickScope } from '../components/transactions/TransactionsQueryToolbar.vue';
import type { TransactionItem } from '../types/contract';
import { formatTransactionAnomalyReason } from '../components/transactions/tx-anomaly';
import { buildCategorySegments, ENTRY_LABELS, filterAndSortTransactions, isSlashFocusEvent, nextSortMode, scrollTxCard, SOURCE_LABELS, stepTxId, useTransactionsList, type SortMode, type TimeFilterState } from '../components/transactions/tx-query-helpers';

const openAccessPanel = inject<() => void>('openAccessPanel', () => {});
const router = inject(routerKey, null);
const quickScope = ref<QuickScope>('all');
const sortMode = ref<SortMode>('time_desc');
const focusedId = ref<string | null>(null);
const hoveredId = ref<string | null>(null);
const galaxyPaused = ref(false);
const editingTx = ref<TransactionItem | null>(null);
const toolbarRef = ref<{ focusInput: () => void } | null>(null);
const openReceipts = reactive(new Set<string>());

const {
  categories, loadCategories, selectedCategoryIds, selectedEntryType, keyword, timeFilter,
  filterOpen, filterSummary, items, summary, segmentItems, hasMore, loading, error, fetchList,
} = useTransactionsList(openAccessPanel, () => { focusedId.value = null; hoveredId.value = null; openReceipts.clear(); });

const selectCatModel = computed<number | null>({ get: () => selectedCategoryIds.value.length === 1 ? selectedCategoryIds.value[0]! : null, set: (val) => { selectedCategoryIds.value = val === null ? [] : [val]; } });
const visibleItems = computed(() => filterAndSortTransactions(items.value, '', quickScope.value, sortMode.value, selectedCategoryIds.value));
const matchedIds = computed(() => (keyword.value.trim() || quickScope.value !== 'all' || selectedCategoryIds.value.length > 0) ? visibleItems.value.map(t => t.id) : null);
const categorySegments = computed(() => buildCategorySegments(categories.value, segmentItems.value));

const inspectTxRow = (id: string | null) => { focusedId.value = id; scrollTxCard(id); };
const stepActive = (delta: -1 | 1) => { focusedId.value = stepTxId(visibleItems.value, focusedId.value, delta); };
const confirmActiveRow = () => { const target = focusedId.value ?? visibleItems.value[0]?.id ?? null; if (target) inspectTxRow(target); };
const onRowToggle = (tx: TransactionItem, ev: Event) => {
  const isOpen = Boolean((ev.target as { open?: boolean } | null)?.open);
  if (isOpen) { focusedId.value = tx.id; if (tx.sourceModality === 'image') openReceipts.add(tx.id); }
  else { if (focusedId.value === tx.id) focusedId.value = null; openReceipts.delete(tx.id); }
};
function toggleCategory(id: number): void {
  const idx = selectedCategoryIds.value.indexOf(id);
  selectedCategoryIds.value = idx >= 0 ? selectedCategoryIds.value.filter(c => c !== id) : [...selectedCategoryIds.value, id];
  void fetchList(true);
}
function clearCategories(): void { if (selectedCategoryIds.value.length === 0) return; selectedCategoryIds.value = []; void fetchList(true); }
function updateTimeFilter(next: TimeFilterState): void { timeFilter.value = next; void fetchList(true); }
let keywordTimer: ReturnType<typeof setTimeout> | null = null;
let suppressKeywordFetch = false;
watch(keyword, () => {
  if (suppressKeywordFetch) { suppressKeywordFetch = false; return; }
  if (keywordTimer) clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => { keywordTimer = null; void fetchList(true); }, 250);
});
function clearSearch(): void {
  if (keywordTimer) { clearTimeout(keywordTimer); keywordTimer = null; }
  if (keyword.value !== '') suppressKeywordFetch = true;
  keyword.value = '';
  quickScope.value = 'all';
  selectedCategoryIds.value = [];
  void fetchList(true);
}
const onKeySlash = (e: KeyboardEvent) => { if (isSlashFocusEvent(e)) { e.preventDefault(); toolbarRef.value?.focusInput(); } };
watch(getAccessToken, () => { void loadCategories(true); void fetchList(true); });
onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') galaxyPaused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKeySlash);
  void loadCategories(); void fetchList(true);
});
onBeforeUnmount(() => { if (keywordTimer) clearTimeout(keywordTimer); if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKeySlash); });
</script>
<template>
  <section class="page">
    <div class="toolbar">
      <h1 class="title">账单明细</h1>
      <button type="button" class="filter-toggle" :aria-expanded="filterOpen" aria-controls="tx-filter-panel" @click="filterOpen = !filterOpen">
        筛选 · {{ filterSummary }}
      </button>
    </div>
    <div id="tx-filter-panel" class="filter" :hidden="!filterOpen">
      <label class="field">
        <span>记录类型</span>
        <select id="tx-entry-select" v-model="selectedEntryType" @change="fetchList(true)">
          <option value="all">全部（含退款/还款/贷款）</option><option value="normal">仅正常</option>
          <option value="refund">退款</option><option value="repayment">还款</option><option value="loan">贷款到账</option>
        </select>
      </label>
      <label class="field">
        <span>按类别筛选</span>
        <select id="tx-cat-select" v-model="selectCatModel" @change="fetchList(true)">
          <option :value="null">全部类别</option>
          <option v-for="cat in categories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
        </select>
      </label>
    </div>
    <p class="count-status" role="status">已加载 {{ items.length }} 笔</p>
    <LoadingSkeleton v-if="loading && items.length === 0" :rows="4" />
    <div v-else-if="error && items.length === 0" class="alert-error" role="alert">
      <span>{{ error }}</span><button type="button" class="btn" @click="fetchList(true)">重试</button>
    </div>
    <EmptyState v-else-if="items.length === 0 && !keyword.trim() && selectedCategoryIds.length === 0 && selectedEntryType === 'all' && timeFilter.mode === 'all'" title="暂无账单明细" hint="前往智能记账录入第一笔收支吧">
      <template #action><a href="/capture" class="btn-primary" @click.prevent="router?.push('/capture')">去智能记账</a></template>
    </EmptyState>
    <div v-else class="workspace">
      <div class="list-pane">
        <TransactionsQueryToolbar
          ref="toolbarRef" :query="keyword" :quick-scope="quickScope" :sort-mode="sortMode"
          :total-count="items.length" :matched-count="(keyword.trim() && quickScope === 'all' && selectedEntryType !== 'refund' && selectedEntryType !== 'repayment' && summary.count >= visibleItems.length) ? summary.count : visibleItems.length" :segments="categorySegments" :selected-cat-ids="selectedCategoryIds" :time-filter="timeFilter"
          @update:query="keyword = $event" @update:quick-scope="quickScope = $event" @update:time-filter="updateTimeFilter"
          @toggle-sort="sortMode = nextSortMode(sortMode)" @toggle-category="toggleCategory" @clear-categories="clearCategories"
          @step="stepActive" @confirm-active="confirmActiveRow"
        />
        <div v-if="visibleItems.length === 0" class="empty-search">
          <span>当前检索条件下没有匹配账单。</span>
          <button type="button" class="btn" @click="clearSearch">清空检索</button>
        </div>
        <div v-else class="list">
          <details v-for="tx in visibleItems" :key="tx.id" :data-tx-id="tx.id" :open="focusedId === tx.id ? true : undefined"
            name="tx-row" class="tx-card" :class="{ 'is-active': focusedId === tx.id, 'is-hovered': hoveredId === tx.id }"
            @mouseenter="hoveredId = tx.id" @mouseleave="hoveredId = hoveredId === tx.id ? null : hoveredId" @toggle="onRowToggle(tx, $event)">
            <summary class="tx-summary">
              <span class="tx-main">
                <span class="cat-pill" :style="{ '--cat-color': tx.category?.color ?? 'var(--color-cat-fallback)' }">{{ tx.category?.name ?? '未分类' }}</span>
                <span v-if="tx.entryType && tx.entryType !== 'normal'" class="neutral-badge">{{ tx.entryType === 'loan' ? '贷款到账' : '不计收支' }}{{ tx.settledAt ? ' · 已结清' : '' }}</span>
                <span v-if="tx.anomalyFlag" class="anomaly-badge">单笔异常</span>
                <strong>{{ formatMerchantDisplay(tx).label }}</strong>
                <span v-if="formatMerchantDisplay(tx).isDefaulted" class="defaulted-tag">未填商户</span>
              </span>
              <span class="tx-meta">
                <span class="time">{{ tx.occurredDate }}</span>
                <AmountText :cents="tx.amountCents" :direction="tx.direction" />
                <button type="button" class="edit-mini" :disabled="(tx.entryType ?? 'normal') === 'refund' || (tx.entryType ?? 'normal') === 'repayment'" :title="(tx.entryType ?? 'normal') === 'refund' || (tx.entryType ?? 'normal') === 'repayment' ? '退款/还款记录不可直接编辑' : '编辑账单'" @click.stop.prevent="editingTx = tx">编辑</button>
                <span class="chevron" aria-hidden="true"></span>
              </span>
            </summary>
            <dl class="tx-details">
              <div><dt>账单类型</dt><dd>{{ ENTRY_LABELS[tx.entryType ?? 'normal'] }}</dd></div>
              <div><dt>录入方式</dt><dd>{{ SOURCE_LABELS[tx.sourceModality] ?? '—' }}</dd></div>
              <div v-if="tx.rawText" class="raw-text"><dt>原始文本</dt>
                <dd>{{ tx.rawText }}<span v-if="tx.rawTextTruncated" class="truncated-tag">（已截断）</span></dd></div>
              <div><dt>发生时间</dt><dd>{{ fmtDateTime(tx.occurredAt) }}</dd></div>
              <div v-if="tx.settledAt"><dt>结清时间</dt><dd>{{ fmtDateTime(tx.settledAt) }}</dd></div>
              <div v-if="formatTransactionAnomalyReason(tx)" class="anomaly-row"><dt>异常原因</dt><dd>{{ formatTransactionAnomalyReason(tx) }}</dd></div>
            </dl>
            <TransactionReceipt v-if="openReceipts.has(tx.id)" :transaction-id="tx.id" :has-receipt="Boolean(tx.sourceRef)" />
          </details>
        </div>
        <p v-if="error" class="alert-error" role="alert">{{ error }}</p>
        <button v-if="hasMore" type="button" class="btn" :disabled="loading" @click="fetchList(false)">
          {{ loading ? '加载中...' : error ? '重试加载更多' : '加载更多' }}
        </button>
      </div>
      <div class="galaxy-pane">
        <TransactionsGalaxyStage :items="items" :matched-ids="matchedIds" :focused-id="focusedId" :hovered-id="hoveredId" :paused="galaxyPaused"
          @select="inspectTxRow" @hover="hoveredId = $event" @toggle-pause="galaxyPaused = !galaxyPaused" @inspect-list="inspectTxRow" />
      </div>
    </div>
    <TransactionEditDialog :open="editingTx !== null" :transaction="editingTx" :categories="categories" @close="editingTx = null" @saved="fetchList(true, true)" @voided="fetchList(true, true)" />
  </section>
</template>

<style scoped>
.page, .list-pane { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
.toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.title { margin: 0; font-size: var(--text-xl); color: var(--cosmos-lunar); }
.filter-toggle, .btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--cosmos-glass-fill); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); cursor: pointer; align-self: center; }
.filter { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: var(--space-3); padding: var(--space-3); background: var(--cosmos-glass-fill); border: var(--border-width) solid var(--cosmos-glass-edge-spec); border-radius: var(--radius-md); backdrop-filter: blur(var(--cosmos-glass-blur)); }
.filter[hidden] { display: none; }
.field { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); color: var(--cosmos-slate); }
.field select { min-height: var(--size-touch); min-width: 0; padding: var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); background: var(--color-input-bg); color: var(--cosmos-lunar); }
.count-status, .time, .tx-details dt, .truncated-tag { margin: 0; font-size: var(--text-xs); color: var(--color-text-muted); }
.workspace { display: grid; grid-template-columns: minmax(0, 24rem) minmax(0, 1fr); gap: var(--space-4); align-items: start; }
.galaxy-pane { position: sticky; top: var(--space-4); min-width: 0; }
.list { display: flex; flex-direction: column; gap: var(--space-2); }
.tx-card { background: var(--cosmos-glass-fill); border: var(--border-width) solid var(--color-border); border-left: 3px solid transparent; border-radius: var(--radius-md); transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease; } .tx-card.is-hovered, .tx-card.is-active { background: var(--color-primary-soft); border-left-color: var(--cosmos-ice); border-color: rgba(199, 231, 255, 0.28); }
.tx-summary { min-height: var(--size-touch); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); padding: var(--space-3); border-radius: inherit; list-style: none; cursor: pointer; } .tx-summary::-webkit-details-marker { display: none; }
.tx-main, .tx-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); min-width: 0; } .tx-meta { margin-left: auto; }
.tx-main strong, .tx-details dd { overflow-wrap: anywhere; }
.defaulted-tag { padding: 1px 6px; border-radius: var(--radius-pill); border: var(--border-width) dashed var(--color-border); font-size: 11px; color: var(--color-text-muted); }
.edit-mini { min-height: 28px; padding: 2px 8px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(165, 180, 252, 0.35); background: rgba(165, 180, 252, 0.14); color: var(--cosmos-lunar); font: inherit; font-size: 11px; cursor: pointer; } .edit-mini:disabled { opacity: 0.4; cursor: not-allowed; }
.chevron { border: solid currentColor; border-width: 0 1px 1px 0; width: 0.5em; height: 0.5em; transform: rotate(45deg); transition: transform var(--motion-fast) ease; } .tx-card[open] .chevron { transform: rotate(225deg); }
.tx-details { margin: 0; padding: var(--space-3); border-top: var(--border-width) solid var(--color-border); display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: var(--space-3); }
.tx-details dd { margin: var(--space-1) 0 0; font-size: var(--text-sm); }
.tx-details .raw-text { grid-column: 1 / -1; } .raw-text dd { white-space: pre-wrap; }
.cat-pill { padding: var(--space-1) var(--space-2); border-radius: var(--radius-pill); font-size: var(--text-xs); background-color: var(--cat-color, var(--color-cat-fallback)); color: var(--color-primary-contrast); font-weight: 600; }
.neutral-badge, .anomaly-badge { padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-pill); font-size: var(--text-xs); color: var(--color-text-muted); white-space: nowrap; }
.anomaly-badge { color: var(--color-danger); border-color: rgba(243, 163, 163, 0.45); background: var(--color-danger-bg); font-weight: 600; } .anomaly-row { grid-column: 1 / -1; } .anomaly-row dd { color: var(--color-danger); }
.btn-primary { display: inline-flex; align-items: center; justify-content: center; min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border-radius: var(--radius-md); background: var(--color-primary); color: var(--color-primary-contrast); text-decoration: none; font-size: var(--text-sm); font-weight: 600; }
.empty-search, .alert-error { padding: var(--space-3); border-radius: var(--radius-md); background: var(--cosmos-glass-fill); border: var(--border-width) solid var(--color-border); color: var(--cosmos-slate); display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); } .alert-error { background: var(--color-danger-bg); color: var(--color-danger); }
@media (max-width: 899px) { .workspace { grid-template-columns: 1fr; } .galaxy-pane { position: static; order: -1; } }
</style>
