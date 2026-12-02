<script setup lang="ts">
import { ref } from 'vue';

export type QuickScope = 'all' | 'expense' | 'income' | 'neutral';
export interface CategorySegment {
  id: number; name: string; color: string; count: number; pct: number;
}

defineProps<{
  query: string;
  quickScope: QuickScope;
  sortMode: 'time' | 'amount';
  totalCount: number;
  matchedCount: number;
  segments: CategorySegment[];
  activeCatId: number | null;
}>();

const emit = defineEmits<{
  'update:query': [val: string];
  'update:quickScope': [val: QuickScope];
  toggleSort: [];
  pickCategory: [id: number | null];
  step: [delta: -1 | 1];
  confirmActive: [];
}>();

const inputEl = ref<HTMLInputElement | null>(null);
const composing = ref(false);

const scopes: Array<{ value: QuickScope; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
  { value: 'neutral', label: '退款·还款' },
];

function onInput(ev: Event): void {
  if (composing.value) return;
  emit('update:query', (ev.target as HTMLInputElement).value);
}

function onCompEnd(ev: Event): void {
  composing.value = false;
  emit('update:query', (ev.target as HTMLInputElement).value);
}

function onKeydown(ev: KeyboardEvent): void {
  if (ev.isComposing || composing.value) return;
  if (ev.key === 'Escape') {
    emit('update:query', '');
    inputEl.value?.blur();
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    emit('step', 1);
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    emit('step', -1);
  } else if (ev.key === 'Enter') {
    emit('confirmActive');
  }
}

defineExpose({ focusInput: () => inputEl.value?.focus() });
</script>

<template>
  <div class="query-card">
    <div class="search-wrap">
      <input
        ref="inputEl"
        type="search"
        class="search-input"
        :value="query"
        placeholder="搜索商户、分类或日期（按 / 聚焦，↑↓ 切换星标）"
        @compositionstart="composing = true"
        @compositionend="onCompEnd"
        @input="onInput"
        @keydown="onKeydown"
      />
      <span v-if="query.trim() || quickScope !== 'all'" class="hits-meta">
        命中 {{ matchedCount }} / {{ totalCount }} 笔
      </span>
    </div>

    <div class="chip-row">
      <div class="chips">
        <button
          v-for="s in scopes"
          :key="s.value"
          type="button"
          class="chip-btn"
          :class="{ 'is-active': quickScope === s.value }"
          @click="emit('update:quickScope', s.value)"
        >
          {{ s.label }}
        </button>
      </div>
      <button type="button" class="sort-btn" :class="{ 'is-active': sortMode === 'amount' }" @click="emit('toggleSort')">
        {{ sortMode === 'amount' ? '金额 ↓' : '时间 ↓' }}
      </button>
    </div>

    <div v-if="segments.length > 0" class="corpus-box">
      <div class="corpus-bars" aria-hidden="true">
        <i
          v-for="seg in segments"
          :key="seg.id"
          class="corpus-seg"
          :style="{ width: `${seg.pct}%`, background: seg.color }"
        ></i>
      </div>
      <div class="corpus-legend">
        <button
          v-for="seg in segments"
          :key="seg.id"
          type="button"
          class="legend-pill"
          :class="{ 'is-active': activeCatId === seg.id }"
          @click="emit('pickCategory', activeCatId === seg.id ? null : seg.id)"
        >
          <span class="leg-dot" :style="{ background: seg.color }" aria-hidden="true"></span>
          <span>{{ seg.name }}</span>
          <strong>{{ seg.count }}</strong>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.query-card { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3); border-radius: var(--radius-lg); background: var(--cosmos-glass-fill); border: var(--border-width) solid var(--cosmos-glass-edge-spec); backdrop-filter: blur(var(--cosmos-glass-blur)); }
.search-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
.search-input { flex: 1 1 13rem; min-width: 0; min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(5, 3, 10, 0.72); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); }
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
.legend-pill { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--cosmos-glass-edge-dim); background: rgba(255, 255, 255, 0.02); color: var(--cosmos-slate); font: inherit; font-size: 11px; cursor: pointer; }
.legend-pill.is-active { border-color: var(--cosmos-ice); background: rgba(199, 231, 255, 0.14); color: var(--cosmos-lunar); }
.leg-dot { width: 6px; height: 6px; border-radius: 50%; }
</style>
