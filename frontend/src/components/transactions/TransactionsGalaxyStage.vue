<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { TransactionItem } from '../../types/contract';
import { formatMerchantDisplay } from '../../utils/merchant';
import { formatCents } from '../../utils/money';
import type { HudAnchor } from '../cosmos/andromeda-tx-data';
import { createAndromedaTxEngine, type AndromedaTxController } from '../cosmos/andromeda-tx-engine';

const props = defineProps<{
  items: TransactionItem[];
  matchedIds: string[] | null;
  focusedId: string | null;
  hoveredId: string | null;
  paused: boolean;
}>();

const emit = defineEmits<{
  select: [id: string | null];
  hover: [id: string | null];
  togglePause: [];
  inspectList: [id: string];
}>();

const canvasEl = ref<HTMLCanvasElement | null>(null);
const hudAnchors = ref<HudAnchor[]>([]);
let engine: AndromedaTxController | null = null;

const activeId = computed(() => props.hoveredId ?? props.focusedId);
const activeTx = computed(() => props.items.find(tx => tx.id === activeId.value) ?? null);

const relatedCount = computed(() => {
  const tx = activeTx.value;
  if (!tx) return 0;
  return props.items.filter(other =>
    other.id !== tx.id
    && (other.id === tx.matchedTransactionId || other.matchedTransactionId === tx.id
      || (other.category?.id && other.category.id === tx.category?.id)
      || other.occurredDate === tx.occurredDate),
  ).length;
});

function formatTxAmount(tx: TransactionItem): string {
  return `${tx.direction === 'income' ? '+' : '-'}${formatCents(tx.amountCents)}`;
}

function resetCamera(): void {
  emit('select', null);
  engine?.resetView();
}

onMounted(() => {
  if (typeof window === 'undefined' || !canvasEl.value || typeof canvasEl.value.getContext !== 'function') return;
  engine = createAndromedaTxEngine(canvasEl.value, props.paused, {
    onSelect: id => emit('select', id),
    onHover: id => emit('hover', id),
    onHudUpdate: anchors => { hudAnchors.value = anchors; },
  });
  engine.start();
  engine.setItems(props.items);
  engine.setMatched(props.matchedIds);
  engine.setActive(props.focusedId, props.hoveredId);
});

watch(() => props.items, list => engine?.setItems(list), { deep: true });
watch(() => props.matchedIds, ids => engine?.setMatched(ids));
watch(() => [props.focusedId, props.hoveredId] as const, ([f, h]) => engine?.setActive(f, h));
watch(() => props.paused, p => engine?.setPaused(p));

onBeforeUnmount(() => {
  engine?.stop();
  engine = null;
});
</script>

<template>
  <div class="galaxy-stage">
    <canvas ref="canvasEl" class="galaxy-canvas" aria-hidden="true"></canvas>

    <div class="hud-top">
      <div class="hud-badge">
        <span class="badge-dot" aria-hidden="true"></span>
        <span>M31 账单星系 · {{ items.length }} 颗恒星</span>
        <button v-if="focusedId" type="button" class="pill-btn is-accent" @click="emit('select', null)">全景巡航</button>
      </div>
      <div class="hud-actions">
        <button type="button" class="pill-btn" @click="resetCamera">重置视角</button>
        <button type="button" class="pill-btn" :aria-pressed="paused" @click="emit('togglePause')">
          {{ paused ? '恢复星图' : '暂停星图' }}
        </button>
      </div>
    </div>

    <div class="hud-stars" aria-label="星系快捷星标">
      <button
        v-for="a in hudAnchors"
        :key="a.id"
        type="button"
        class="hud-star-pill"
        :class="{ 'is-focus': a.isFocus, 'is-match': a.kind === 'match' }"
        :style="{ transform: `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)` }"
        @click="emit('select', a.id)"
      >
        <span class="star-dot" :style="{ backgroundColor: `rgb(${a.rgb})` }" aria-hidden="true"></span>
        <span class="star-label">{{ a.label }}</span>
        <span class="star-sub">{{ a.sub }}</span>
      </button>
    </div>

    <div v-if="activeTx" class="inspector-pod" role="region" aria-label="星系焦点账单">
      <div class="pod-head">
        <span class="pod-cat" :style="{ '--cat-color': activeTx.category?.color ?? 'var(--color-cat-fallback)' }">
          {{ activeTx.category?.name ?? '未分类' }}
        </span>
        <span class="pod-rel">关联星群 {{ relatedCount }} 笔</span>
      </div>
      <div class="pod-title">{{ formatMerchantDisplay(activeTx).label }}</div>
      <div class="pod-meta">
        <span>{{ activeTx.occurredDate }}</span>
        <strong class="pod-amt">{{ formatTxAmount(activeTx) }}</strong>
      </div>
      <button type="button" class="pod-btn" @click="emit('inspectList', activeTx.id)">定位账单详情</button>
    </div>

    <div v-if="!activeTx" class="hud-hint">拖拽旋转 3D 星盘 · 滚轮缩放 · 点击恒星点亮关联星链</div>
  </div>
</template>

<style scoped>
.galaxy-stage { position: relative; min-height: 28rem; height: min(72vh, 38rem); border-radius: var(--radius-lg); overflow: hidden; border: var(--border-width) solid var(--cosmos-glass-edge-spec); background: var(--cosmos-deep); box-shadow: var(--shadow-md); }
.galaxy-canvas { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
.galaxy-canvas:active { cursor: grabbing; }
.hud-top { position: absolute; top: var(--space-3); left: var(--space-3); right: var(--space-3); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); pointer-events: none; z-index: 2; }
.hud-badge, .hud-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); padding: var(--space-1) var(--space-3); border-radius: var(--radius-pill); background: rgba(7, 5, 16, 0.72); border: var(--border-width) solid var(--cosmos-glass-edge-spec); backdrop-filter: blur(12px); font-size: var(--text-xs); color: var(--cosmos-lunar); pointer-events: auto; }
.badge-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--cosmos-ice); box-shadow: 0 0 8px var(--cosmos-ice); }
.pill-btn { min-height: 28px; padding: 2px 10px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(244, 242, 255, 0.14); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.pill-btn.is-accent { background: rgba(165, 180, 252, 0.22); border-color: var(--cosmos-periwinkle); }
.hud-stars { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 1; }
.hud-star-pill { position: absolute; top: 0; left: 0; margin: -13px 0 0 14px; display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(244, 242, 255, 0.22); background: rgba(7, 5, 16, 0.78); backdrop-filter: blur(8px); color: var(--cosmos-lunar); font: inherit; font-size: 11px; white-space: nowrap; cursor: pointer; pointer-events: auto; box-shadow: 0 6px 18px rgba(5, 3, 10, 0.55); transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease; }
.hud-star-pill.is-focus { margin: -36px 0 0 -14px; border-color: var(--cosmos-ice); background: rgba(49, 46, 129, 0.88); pointer-events: none; }
.hud-star-pill.is-match { margin: 8px 0 0 14px; border-color: var(--color-warning); }
.star-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.star-label { max-width: 8.5em; overflow: hidden; text-overflow: ellipsis; }
.star-sub { color: var(--cosmos-ice); font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.inspector-pod { position: absolute; right: var(--space-3); bottom: var(--space-3); width: min(15.5rem, calc(100% - var(--space-6))); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: rgba(7, 5, 16, 0.86); border: var(--border-width) solid rgba(199, 231, 255, 0.28); backdrop-filter: blur(14px); display: flex; flex-direction: column; gap: 6px; z-index: 2; }
.pod-head, .pod-meta { display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); font-size: var(--text-xs); color: var(--cosmos-slate); }
.pod-cat { padding: 2px 8px; border-radius: var(--radius-pill); background: var(--cat-color); color: var(--cosmos-void); font-weight: 600; }
.pod-title { font-size: var(--text-sm); font-weight: 600; color: var(--cosmos-lunar); overflow-wrap: anywhere; }
.pod-amt { font-family: var(--font-mono); font-size: var(--text-base); color: var(--cosmos-ice); }
.pod-btn { min-height: 36px; border-radius: var(--radius-sm); border: var(--border-width) solid rgba(165, 180, 252, 0.35); background: rgba(165, 180, 252, 0.14); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); font-weight: 600; cursor: pointer; }
.hud-hint { position: absolute; left: var(--space-3); bottom: var(--space-3); font-size: 11px; color: var(--cosmos-slate); pointer-events: none; z-index: 1; }
@media (max-width: 899px) { .galaxy-stage { min-height: 21rem; height: 23rem; } .hud-hint { display: none; } }
</style>
