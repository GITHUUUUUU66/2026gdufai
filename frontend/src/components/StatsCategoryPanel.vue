<script setup lang="ts">
import { computed, ref } from 'vue';
import type { StatsBucket } from '../types/contract';
import AmountText from './AmountText.vue';

const props = defineProps<{
  buckets: StatsBucket[];
  period: string;
}>();

const emit = defineEmits<{ 'update:period': [value: string] }>();
const showAll = ref(false);
const activeKind = ref<'expense' | 'income'>('expense');
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

const activeBucket = computed(() => props.buckets.find(b => b.period === props.period));
const breakdown = computed(() =>
  (activeBucket.value?.categories ?? [])
    .filter(c => c.kind === activeKind.value && c.totalCents > 0)
    .sort((a, b) => b.totalCents - a.totalCents),
);
const visibleCategories = computed(() => (showAll.value ? breakdown.value : breakdown.value.slice(0, 5)));
</script>

<template>
  <section class="category-chart" aria-labelledby="category-chart-title">
    <div class="cat-toolbar">
      <div class="cat-head-left">
        <h2 id="category-chart-title">{{ activeKind === 'expense' ? '分类支出' : '分类收入' }}</h2>
        <div class="kind-switch" role="radiogroup" aria-label="收支分类视角">
          <label class="kind-opt" :class="{ 'is-active': activeKind === 'expense' }">
            <input type="radio" name="stats-cat-kind" value="expense" :checked="activeKind === 'expense'" @change="activeKind = 'expense'; showAll = false" />
            <span>支出分类</span>
          </label>
          <label class="kind-opt" :class="{ 'is-active': activeKind === 'income' }">
            <input type="radio" name="stats-cat-kind" value="income" :checked="activeKind === 'income'" @change="activeKind = 'income'; showAll = false" />
            <span>收入分类</span>
          </label>
        </div>
      </div>
      <label v-if="buckets.length > 1" class="period-filter">
        <span>日期</span>
        <select :value="period" @change="emit('update:period', ($event.target as HTMLSelectElement).value)">
          <option v-for="bucket in buckets" :key="bucket.period" :value="bucket.period">{{ bucket.period }}</option>
        </select>
      </label>
    </div>
    <p v-if="!breakdown.length" class="category-empty">这一时段暂无{{ activeKind === 'expense' ? '分类支出' : '分类收入' }}。</p>
    <template v-else>
      <ol class="category-list">
        <li v-for="category in visibleCategories" :key="category.categoryId">
          <div class="category-label">
            <span>{{ category.name }}</span>
            <span class="category-value"><AmountText :cents="category.totalCents" :direction="activeKind" /> · {{ percent.format(category.ratio) }}</span>
          </div>
          <div class="category-track" aria-hidden="true">
            <div :style="{ width: percent.format(category.ratio), backgroundColor: category.color }"></div>
          </div>
        </li>
      </ol>
      <button v-if="breakdown.length > 5" type="button" class="toggle-all" @click="showAll = !showAll">
        {{ showAll ? '收起' : `查看全部（共 ${breakdown.length} 项）` }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.category-chart { display: grid; gap: var(--space-3); }
.cat-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.cat-head-left { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
.category-chart h2 { margin: 0; font-size: var(--text-lg); }
.kind-switch { display: inline-grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2px; background: var(--color-surface-muted); border-radius: var(--radius-pill); gap: 2px; }
.kind-opt { position: relative; min-height: 30px; padding: 0 10px; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-pill); font-size: var(--text-xs); color: var(--color-text-muted); cursor: pointer; }
.kind-opt input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.kind-opt.is-active { background: var(--color-primary-soft); color: var(--cosmos-lunar); font-weight: 600; }
.period-filter { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); }
.period-filter select { min-height: var(--size-touch); padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-sm); font-family: inherit; font-size: var(--text-base); background: var(--color-input-bg); color: var(--color-text); }
.category-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
.category-label { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); overflow-wrap: anywhere; font-size: var(--text-sm); }
.category-value { color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
.category-track { height: var(--size-progress-height); margin-top: var(--space-1); background: var(--color-surface-muted); overflow: hidden; border-radius: var(--radius-pill); }
.category-track div { height: 100%; }
.category-empty { margin: 0; color: var(--color-text-muted); font-size: var(--text-sm); }
.toggle-all { justify-self: center; min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-text); font: inherit; font-size: var(--text-sm); cursor: pointer; }
</style>
