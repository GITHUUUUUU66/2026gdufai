<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getRecordingProgress } from '../../api';
import { getAccessToken } from '../../api/access-token';
import type { RecordingProgress, StatsBucket } from '../../types/contract';
import { formatCents } from '../../utils/money';
import RecordingStarCanvas from './RecordingStarCanvas.vue';

const props = defineProps<{ recordedBatchId: string | null }>();
const expanded = ref(false);
const progress = ref<RecordingProgress | null>(null);
const days = ref<StatsBucket[]>([]);
const today = ref('');
const loading = ref(true);
const error = ref(false);
const hoveredIndex = ref<number | null>(null);
const pinnedIndex = ref<number | null>(null);
const motionPaused = ref(false);
const recordedDays = computed(() => days.value.filter(day => day.count > 0).length);
const activeIndex = computed(() => hoveredIndex.value ?? pinnedIndex.value);
const stagePercent = computed(() => {
  const value = progress.value;
  if (!value) return 0;
  if (!value.nextStage) return 100;
  const span = value.nextStage.thresholdDays - value.stage.thresholdDays;
  if (span <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round(((value.totalRecordedDays - value.stage.thresholdDays) / span) * 100)));
});
const activeSummary = computed(() => {
  if (activeIndex.value === null) return '近 7 天粒子星轨 · 悬停或点选星柱查看单日记录';
  const d = days.value[activeIndex.value];
  if (!d) return '近 7 天粒子星轨';
  const label = d.period === today.value ? '今天' : d.period.slice(5).replace('-', '/');
  if (d.count === 0) return `${label} · 暂无记录`;
  const parts = [`${label} · ${d.count} 笔`];
  if (d.expenseCents > 0) parts.push(`支出 ${formatCents(d.expenseCents)}`);
  if (d.incomeCents > 0) parts.push(`收入 ${formatCents(d.incomeCents)}`);
  return parts.join(' · ');
});
let requestId = 0;

function togglePin(idx: number): void {
  pinnedIndex.value = pinnedIndex.value === idx ? null : idx;
}

async function refresh(): Promise<void> {
  const id = ++requestId;
  loading.value = true;
  error.value = false;
  try {
    const result = await getRecordingProgress();
    if (id !== requestId) return;
    if (!Array.isArray(result.recent7) || result.recent7.length !== 7) {
      throw new Error('近七天统计缺少每日记录');
    }
    progress.value = result;
    days.value = result.recent7;
    today.value = result.today;
  } catch {
    if (id !== requestId) return;
    progress.value = null;
    days.value = [];
    error.value = true;
  } finally {
    if (id === requestId) loading.value = false;
  }
}

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    motionPaused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  void refresh();
});
onBeforeUnmount(() => { requestId += 1; });
watch(() => props.recordedBatchId, id => { if (id) void refresh(); });
watch(getAccessToken, () => { progress.value = null; days.value = []; void refresh(); });
</script>

<template>
  <section class="recording-tree">
    <button id="recording-tree-toggle" class="tree-toggle" type="button"
      :aria-expanded="expanded" aria-controls="recording-tree-days" @click="expanded = !expanded">
      <span class="tree-icon" aria-hidden="true">✦</span>
      <span class="tree-label">
        <strong>记账星图 · 近 7 天</strong>
        <span role="status">{{ error ? '进度暂不可用' : days.length && progress ? `第 ${progress.stage.level} 阶段 · ${progress.stage.name} · 近 7 天已记录 ${recordedDays} 天` : '正在读取近 7 天记录…' }}</span>
      </span>
      <span v-if="days.length" class="mini-bars" aria-hidden="true">
        <span v-for="d in days" :key="d.period" class="mini-pip" :class="{ lit: d.count > 0 }"></span>
      </span>
      <span class="tree-chevron" aria-hidden="true">{{ expanded ? '⌃' : '⌄' }}</span>
    </button>
    <div id="recording-tree-days" class="tree-content" :hidden="!expanded" :aria-busy="loading">
      <div v-if="expanded && error" class="tree-error">
        <p role="alert">暂时无法读取记账进度。</p>
        <button type="button" class="tree-retry" @click="refresh">重试</button>
      </div>
      <template v-else-if="expanded && days.length">
        <div v-if="progress" class="stage-progress">
          <div class="stage-copy">
            <strong>第 {{ progress.stage.level }} 阶段 · {{ progress.stage.name }}</strong>
            <span v-if="progress.nextStage">距「{{ progress.nextStage.name }}」还差 {{ progress.daysToNextStage }} 天</span>
            <span v-else>已达最高阶段</span>
          </div>
          <div class="stage-track" role="progressbar" :aria-valuenow="stagePercent" aria-valuemin="0" aria-valuemax="100"
            :aria-label="`记账成长进度，累计 ${progress.totalRecordedDays} 天`">
            <div class="stage-fill" :style="{ width: `${stagePercent}%` }"></div>
          </div>
          <span class="stage-total">累计记账 {{ progress.totalRecordedDays }} 天</span>
        </div>
        <div class="starbar-meta">
          <span class="starbar-summary">{{ activeSummary }}</span>
          <button type="button" class="starbar-motion" :aria-pressed="motionPaused" @click="motionPaused = !motionPaused">
            {{ motionPaused ? '恢复粒子' : '暂停粒子' }}
          </button>
        </div>
        <RecordingStarCanvas :days="days" :today="today" :active-index="activeIndex" :paused="motionPaused"
          @hover="hoveredIndex = $event" @select="togglePin($event)" />
        <ol class="tree-days" aria-label="近 7 天记账日期">
          <li v-for="(day, idx) in days" :key="day.period" :data-date="day.period"
            :class="{ 'is-lit': day.count > 0, 'is-active': activeIndex === idx }"
            @mouseenter="hoveredIndex = idx" @mouseleave="hoveredIndex = null" @click="togglePin(idx)">
            <span class="star-pip" :class="{ lit: day.count > 0 }" aria-hidden="true">{{ day.count > 0 ? '✦' : '·' }}</span>
            <time :datetime="day.period">{{ day.period === today ? '今天' : day.period.slice(5).replace('-', '/') }}</time>
            <span class="day-count" aria-hidden="true">{{ day.count > 0 ? `${day.count}笔` : '—' }}</span>
            <span class="sr-only">{{ day.count > 0 ? '已记录' : '未记录' }}</span>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>

<style scoped>
.recording-tree { border-radius: var(--radius-lg); background: var(--cosmos-glass-fill); -webkit-backdrop-filter: blur(var(--cosmos-glass-blur)); backdrop-filter: blur(var(--cosmos-glass-blur)); box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), inset 0 0 0 1px var(--cosmos-glass-edge-dim); }
.tree-toggle { width: 100%; min-height: var(--size-touch); display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3) var(--space-4); border: 0; border-radius: inherit; background: transparent; color: var(--cosmos-lunar); font: inherit; text-align: left; cursor: pointer; }
.tree-icon { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: rgba(165, 180, 252, 0.12); color: var(--cosmos-ice); border: var(--border-width) solid rgba(199, 231, 255, 0.24); font-size: var(--text-base); flex: none; }
.tree-label { flex: 1; display: grid; gap: var(--space-1); min-width: 0; }
.tree-label span, .tree-days time, .day-count { font-size: var(--text-xs); color: var(--cosmos-slate); font-variant-numeric: tabular-nums; }
.mini-bars { display: inline-flex; align-items: flex-end; gap: 3px; height: 1rem; padding: 0 var(--space-1); }
.mini-pip { width: 3px; height: 4px; border-radius: 2px; background: rgba(165, 180, 252, 0.22); }
.mini-pip.lit { height: 14px; background: var(--cosmos-ice); box-shadow: 0 0 8px rgba(199, 231, 255, 0.55); }
.tree-chevron { font-size: var(--text-lg); color: var(--cosmos-slate); }
.tree-content { border-top: var(--border-width) solid var(--cosmos-glass-edge-dim); padding: var(--space-3); display: grid; gap: var(--space-3); }
.stage-progress { display: grid; gap: var(--space-2); padding: var(--space-3); border-radius: var(--radius-md); background: rgba(165, 180, 252, 0.08); }
.stage-copy { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-1) var(--space-3); font-size: var(--text-xs); color: var(--cosmos-ice); }
.stage-copy strong { color: var(--cosmos-lunar); }
.stage-copy span { color: var(--cosmos-slate); }
.stage-track { height: var(--size-progress-height); overflow: hidden; border-radius: var(--radius-pill); background: rgba(165, 180, 252, 0.16); }
.stage-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, rgba(165, 180, 252, 0.75), rgba(199, 231, 255, 0.95)); transition: width var(--motion-base) ease; }
.stage-total { font-size: var(--text-xs); color: var(--cosmos-slate); font-variant-numeric: tabular-nums; }
.starbar-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
.starbar-summary { font-size: var(--text-xs); color: var(--cosmos-ice); font-variant-numeric: tabular-nums; }
.starbar-motion { min-height: var(--size-touch); padding: var(--space-1) var(--space-3); border: var(--border-width) solid rgba(165, 180, 252, 0.24); border-radius: var(--radius-pill); background: rgba(165, 180, 252, 0.1); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.tree-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-1); margin: 0; padding: 0; list-style: none; text-align: center; }
.tree-days li { min-width: 0; display: grid; justify-items: center; gap: 2px; padding: var(--space-1) 0; border-radius: var(--radius-sm); cursor: pointer; }
.tree-days li.is-active { background: rgba(165, 180, 252, 0.12); }
.tree-days time { white-space: nowrap; }
.star-pip { font-size: var(--text-xs); color: var(--cosmos-slate); line-height: 1; }
.star-pip.lit { color: var(--cosmos-ice); text-shadow: 0 0 10px rgba(199, 231, 255, 0.7); }
.tree-error { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.tree-error p { margin: 0; font-size: var(--text-sm); }
.tree-retry { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); color: inherit; font: inherit; cursor: pointer; }
@media (max-width: 599px) { .mini-bars { display: none; } }
</style>
