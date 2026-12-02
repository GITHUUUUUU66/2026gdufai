<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createHomeStarfieldEngine, type HomeStarfieldController } from './cosmos/home-starfield-engine';

const props = withDefaults(defineProps<{ paused?: boolean }>(), { paused: false });
const canvasEl = ref<HTMLCanvasElement | null>(null);
const grainFilterId = 'cosmos-grain-noise';
let engine: HomeStarfieldController | null = null;

onMounted(() => {
  if (typeof window === 'undefined' || !canvasEl.value || typeof canvasEl.value.getContext !== 'function') return;
  engine = createHomeStarfieldEngine(canvasEl.value, props.paused);
  engine.start();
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
  <div class="cosmos" aria-hidden="true">
    <canvas ref="canvasEl" class="cosmos-canvas"></canvas>
    <svg class="cosmos-grain" width="100%" height="100%">
      <filter :id="grainFilterId">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" :filter="`url(#${grainFilterId})`" />
    </svg>
  </div>
</template>

<style scoped>
.cosmos {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  background: var(--cosmos-void);
}
.cosmos-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.cosmos-grain {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: var(--cosmos-grain-opacity);
}
</style>
