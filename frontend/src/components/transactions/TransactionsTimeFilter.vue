<script setup lang="ts">
import type { TimeFilterMode, TimeFilterState } from './tx-query-helpers';

const props = defineProps<{ modelValue: TimeFilterState }>();
const emit = defineEmits<{ 'update:modelValue': [val: TimeFilterState] }>();

const modes: Array<{ value: TimeFilterMode; label: string }> = [
  { value: 'all', label: '全部时间' },
  { value: 'recent7', label: '近 7 天' },
  { value: 'day', label: '按日' },
  { value: 'month', label: '按月' },
  { value: 'year', label: '按年' },
  { value: 'custom', label: '自定义' },
];

function patch(next: Partial<TimeFilterState>): void {
  emit('update:modelValue', { ...props.modelValue, ...next });
}
</script>

<template>
  <div class="time-filter">
    <div class="time-modes" role="group" aria-label="时间筛选维度">
      <button
        v-for="m in modes"
        :key="m.value"
        type="button"
        class="time-pill"
        :class="{ 'is-active': modelValue.mode === m.value }"
        @click="patch({ mode: m.value })"
      >{{ m.label }}</button>
    </div>

    <div v-if="modelValue.mode === 'day'" class="time-inputs">
      <label class="time-field"><span>日期</span><input type="date" :value="modelValue.date" @change="patch({ date: ($event.target as HTMLInputElement).value })" /></label>
    </div>
    <div v-else-if="modelValue.mode === 'month'" class="time-inputs">
      <label class="time-field"><span>月份</span><input type="month" :value="modelValue.month" @change="patch({ month: ($event.target as HTMLInputElement).value })" /></label>
    </div>
    <div v-else-if="modelValue.mode === 'year'" class="time-inputs">
      <label class="time-field"><span>年份</span><input type="number" min="2000" max="2099" step="1" :value="modelValue.year" @change="patch({ year: ($event.target as HTMLInputElement).value })" /></label>
    </div>
    <div v-else-if="modelValue.mode === 'custom'" class="time-inputs">
      <label class="time-field"><span>从</span><input type="date" :value="modelValue.from" @change="patch({ from: ($event.target as HTMLInputElement).value })" /></label>
      <label class="time-field"><span>至</span><input type="date" :value="modelValue.to" @change="patch({ to: ($event.target as HTMLInputElement).value })" /></label>
    </div>
  </div>
</template>

<style scoped>
.time-filter { display: flex; flex-direction: column; gap: 6px; padding-top: var(--space-2); border-top: var(--border-width) solid var(--cosmos-glass-edge-dim); }
.time-modes, .time-inputs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.time-pill { min-height: 28px; padding: 3px 9px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.03); color: var(--cosmos-slate); font: inherit; font-size: 11px; cursor: pointer; }
.time-pill.is-active { border-color: var(--cosmos-periwinkle); background: var(--color-primary-soft); color: var(--cosmos-lunar); font-weight: 600; }
.time-field { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--cosmos-slate); }
.time-field input { min-height: 32px; padding: 4px 8px; border-radius: var(--radius-sm); border: var(--border-width) solid var(--color-border); background: var(--color-input-bg); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); min-width: 0; }
@media (max-width: 600px) { .time-inputs { flex-direction: column; align-items: stretch; } .time-field { width: 100%; justify-content: space-between; } .time-field input { flex: 1; min-height: var(--size-touch); font-size: var(--text-base); } }
</style>
