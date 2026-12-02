<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { StatsBucket } from '../../types/contract';
import {
  createRecordingStarbarEngine,
  type RecordingStarbarController,
  type StarBarDay,
} from '../cosmos/recording-starbar-engine';

const props = defineProps<{
  days: StatsBucket[];
  today: string;
  activeIndex: number | null;
  paused: boolean;
}>();

const emit = defineEmits<{
  hover: [index: number | null];
  select: [index: number];
}>();

const canvasEl = ref<HTMLCanvasElement | null>(null);
let engine: RecordingStarbarController | null = null;

function mapDays(): StarBarDay[] {
  return props.days.map(d => ({
    period: d.period,
    count: d.count,
    expenseCents: d.expenseCents,
    incomeCents: d.incomeCents,
    isToday: d.period === props.today,
  }));
}

onMounted(() => {
  if (typeof window === 'undefined' || !canvasEl.value || typeof canvasEl.value.getContext !== 'function') return;
  engine = createRecordingStarbarEngine(
    canvasEl.value,
    props.paused,
    idx => emit('hover', idx),
    idx => emit('select', idx),
  );
  engine.start();
  engine.setDays(mapDays());
  engine.setActive(props.activeIndex);
});

watch(() => [props.days, props.today], () => {
  engine?.setDays(mapDays());
}, { deep: true });

watch(() => props.activeIndex, idx => {
  engine?.setActive(idx);
});

watch(() => props.paused, val => {
  engine?.setPaused(val);
});

onBeforeUnmount(() => {
  engine?.stop();
  engine = null;
});
</script>

<template>
  <div class="starbar-stage">
    <canvas ref="canvasEl" class="starbar-canvas" aria-hidden="true"></canvas>
  </div>
</template>

<style scoped>
.starbar-stage {
  position: relative;
  width: 100%;
  height: 11rem;
  border-radius: var(--radius-md);
  overflow: hidden;
  border: var(--border-width) solid rgba(244, 242, 255, 0.08);
  background: var(--cosmos-deep);
}
.starbar-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
}
@media (max-width: 599px) {
  .starbar-stage {
    height: 9.5rem;
  }
}
</style>
