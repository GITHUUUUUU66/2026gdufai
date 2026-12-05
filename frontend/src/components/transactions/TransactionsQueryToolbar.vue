<script setup lang="ts">
import { ref } from 'vue';
import TransactionsTimeFilter from './TransactionsTimeFilter.vue';
import { SORT_LABELS, type SortMode, type TimeFilterState } from './tx-query-helpers';

export type QuickScope = 'all' | 'expense' | 'income' | 'neutral';
export interface CategorySegment {
  id: number; name: string; color: string; count: number; pct: number;
}

defineProps<{
  query: string;
  quickScope: QuickScope;
  sortMode: SortMode;
  totalCount: number;
  matchedCount: number;
  segments: CategorySegment[];
  selectedCatIds: number[];
  timeFilter: TimeFilterState;
}>();

const emit = defineEmits<{
  'update:query': [val: string];
  'update:quickScope': [val: QuickScope];
  'update:timeFilter': [val: TimeFilterState];
  toggleSort: [];
  toggleCategory: [id: number];
  clearCategories: [];
  step: [delta: -1 | 1];
  confirmActive: [];
}>();

const inputEl = ref<HTMLInputElement | null>(null);
const composing = ref(false);
const scopes: Array<{ value: QuickScope; label: string }> = [
  { value: 'all', label: '全部' }, { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' }, { value: 'neutral', label: '退款·还款' },
];

function onInput(ev: Event): void { if (!composing.value) emit('update:query', (ev.target as HTMLInputElement).value); }
function onCompEnd(ev: Event): void { composing.value = false; emit('update:query', (ev.target as HTMLInputElement).value); }
function onKeydown(ev: KeyboardEvent): void {
  if (ev.isComposing || composing.value) return;
  if (ev.key === 'Escape') { emit('update:query', ''); inputEl.value?.blur(); }
  else if (ev.key === 'ArrowDown') { ev.preventDefault(); emit('step', 1); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); emit('step', -1); }
  else if (ev.key === 'Enter') emit('confirmActive');
}
defineExpose({ focusInput: () => inputEl.value?.focus() });
</script>

<template>
  <div class="query-card">
    <div class="search-wrap">
      <input
        ref="inputEl" type="search" class="search-input" :value="query"
        placeholder="搜索商户或备注（按 / 聚焦，↑↓ 切换星标）"
        @compositionstart="composing = true" @compositionend="onCompEnd" @input="onInput" @keydown="onKeydown"
      />
      <span v-if="query.trim() || quickScope !== 'all' || selectedCatIds.length > 0" class="hits-meta">
        <template v-if="query.trim()">命中 {{ matchedCount }} 笔</template>
        <template v-else>命中 {{ matchedCount }} / {{ totalCount }} 笔</template>
      </span>
    </div>

    <div class="chip-row">
      <div class="chips">
        <button v-for="s in scopes" :key="s.value" type="button" class="chip-btn" :class="{ 'is-active': quickScope === s.value }"
          @click="emit('update:quickScope', s.value)">{{ s.label }}</button>
      </div>
      <button type="button" class="sort-btn" :class="{ 'is-active': sortMode !== 'time_desc' }" @click="emit('toggleSort')">
        {{ SORT_LABELS[sortMode] }}
      </button>
    </div>

    <TransactionsTimeFilter :model-value="timeFilter" @update:model-value="emit('update:timeFilter', $event)" />

    <div v-if="segments.length > 0" class="corpus-box">
      <div class="corpus-bars" aria-hidden="true">
        <i v-for="seg in segments.filter(s => s.pct > 0)" :key="seg.id" class="corpus-seg" :style="{ width: `${seg.pct}%`, background: seg.color }"></i>
      </div>
      <div class="corpus-legend" role="group" aria-label="多选分类筛选">
        <button type="button" class="legend-reset" :class="{ 'is-active': selectedCatIds.length === 0 }" @click="emit('clearCategories')">
          <span>全部分类</span>
        </button>
        <button
          v-for="seg in segments" :key="seg.id" type="button" class="legend-pill"
          :class="{ 'is-active': selectedCatIds.includes(seg.id) }" :aria-pressed="selectedCatIds.includes(seg.id)"
          :style="{ '--seg-color': seg.color }"
          @click="emit('toggleCategory', seg.id)"
        >
          <span class="leg-dot" :style="{ background: seg.color }" aria-hidden="true"></span>
          <span>{{ seg.name }}</span>
          <strong v-if="seg.count > 0">{{ seg.count }}</strong>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.query-card { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3); border-radius: var(--radius-lg); background: var(--cosmos-glass-fill); border: var(--border-width) solid var(--cosmos-glass-edge-spec); backdrop-filter: blur(var(--cosmos-glass-blur)); }
.search-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.search-input { flex: 1 1 13rem; min-width: 0; min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: var(--color-input-bg); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); }
.search-input::placeholder { color: var(--cosmos-slate); }
.hits-meta { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--cosmos-ice); white-space: nowrap; }
.chip-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip-btn, .sort-btn { min-height: 32px; padding: 4px 10px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.03); color: var(--cosmos-slate); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.chip-btn.is-active, .sort-btn.is-active { border-color: var(--cosmos-periwinkle); background: var(--color-primary-soft); color: var(--cosmos-lunar); font-weight: 600; }
.corpus-box { display: flex; flex-direction: column; gap: var(--space-2); padding-top: var(--space-2); border-top: var(--border-width) solid var(--cosmos-glass-edge-dim); }
.corpus-bars { display: flex; height: 6px; border-radius: var(--radius-pill); overflow: hidden; background: rgba(255, 255, 255, 0.04); }
.corpus-seg { display: block; height: 100%; }
.corpus-legend { display: flex; flex-wrap: wrap; gap: 6px; }
.legend-pill, .legend-reset { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--cosmos-glass-edge-dim); background: rgba(255, 255, 255, 0.02); color: var(--cosmos-slate); font: inherit; font-size: 11px; cursor: pointer; transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease, box-shadow var(--motion-fast) ease, color var(--motion-fast) ease; }
.legend-pill.is-active { border-color: var(--seg-color, var(--cosmos-ice)); background: rgba(199, 231, 255, 0.2); background: color-mix(in srgb, var(--seg-color, #c7e7ff) 24%, rgba(16, 13, 34, 0.88)); color: var(--cosmos-lunar); font-weight: 600; box-shadow: 0 0 0 1px color-mix(in srgb, var(--seg-color, #c7e7ff) 48%, transparent), 0 0 12px color-mix(in srgb, var(--seg-color, #c7e7ff) 32%, transparent); }
.legend-pill.is-active .leg-dot { box-shadow: 0 0 8px var(--seg-color, var(--cosmos-ice)); }
.legend-reset.is-active { border-color: var(--cosmos-ice); background: rgba(199, 231, 255, 0.22); color: var(--cosmos-lunar); font-weight: 600; box-shadow: 0 0 10px rgba(199, 231, 255, 0.24); }
.leg-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
@media (max-width: 767px) { .legend-pill, .legend-reset { min-height: 32px; padding: 5px 10px; font-size: var(--text-xs); } }
</style>
