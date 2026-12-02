<script setup lang="ts">
interface ClockEntry {
  to: string;
  label: string;
  sub: string;
  slotClass: string;
}

const entries: ClockEntry[] = [
  { to: '/capture', label: '智能记账', sub: '12 点 · 多模态', slotClass: 'slot-12' },
  { to: '/transactions', label: '账单明细', sub: '3 点 · 收支流水', slotClass: 'slot-3' },
  { to: '/stats', label: '消费统计', sub: '6 点 · 分类与趋势', slotClass: 'slot-6' },
  { to: '/budget', label: '月度预算', sub: '9 点 · 进度提醒', slotClass: 'slot-9' },
];
</script>

<template>
  <nav class="clock-nav" aria-label="功能入口">
    <div class="clock-ring" aria-hidden="true"></div>
    <div class="clock-center" aria-hidden="true">其喵</div>
    <ul class="clock-list">
      <li v-for="entry in entries" :key="entry.to" :class="['clock-item', entry.slotClass]">
        <RouterLink :to="entry.to" class="clock-link" :aria-label="entry.label">
          <strong class="clock-title">{{ entry.label }}</strong>
          <span class="clock-sub">{{ entry.sub }}</span>
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.clock-nav { position: relative; z-index: 1; width: 100%; max-width: 28rem; margin: 0 auto; padding: var(--space-3); }
.clock-ring {
  position: absolute;
  inset: calc(var(--space-3) + (100% - var(--space-3) * 2) / 6);
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(244, 242, 255, 0.08), 0 0 48px rgba(49, 46, 129, 0.35);
  pointer-events: none;
}
.clock-ring::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(from 0deg, transparent 0deg, rgba(165, 180, 252, 0) 200deg, rgba(199, 231, 255, 0.85) 300deg, rgba(139, 124, 246, 0.3) 330deg, transparent 360deg);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #fff calc(100% - 1px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #fff calc(100% - 1px));
  animation: orbit-glint var(--dur-spin-near) linear infinite;
}
@keyframes orbit-glint { to { transform: rotate(360deg); } }
.clock-center {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 5rem;
  height: 5rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-weight: 600;
  letter-spacing: var(--cosmos-title-tracking);
  color: var(--cosmos-lunar);
  background: radial-gradient(circle at 32% 26%, #2a2766 0%, #120e2c 52%, var(--cosmos-deep) 100%);
  box-shadow: inset 2px 3px 6px rgba(199, 231, 255, 0.32), inset -6px -8px 16px rgba(5, 3, 10, 0.85), 0 0 0 1px rgba(244, 242, 255, 0.08), 0 0 48px rgba(165, 180, 252, 0.22);
  pointer-events: none;
}
.clock-list {
  position: relative;
  z-index: 1;
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  aspect-ratio: 1 / 1;
  gap: var(--space-2);
  align-items: center;
  justify-items: center;
}
.slot-12 { grid-column: 2; grid-row: 1; }
.slot-3 { grid-column: 3; grid-row: 2; }
.slot-6 { grid-column: 2; grid-row: 3; }
.slot-9 { grid-column: 1; grid-row: 2; }
.clock-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-width: 9.5rem;
  min-height: var(--size-touch);
  gap: 2px;
  padding: var(--space-3) var(--space-2);
  border-radius: var(--radius-lg);
  background: var(--cosmos-glass-fill);
  -webkit-backdrop-filter: blur(var(--cosmos-glass-blur));
  backdrop-filter: blur(var(--cosmos-glass-blur));
  box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), inset 0 0 0 1px var(--cosmos-glass-edge-dim), 0 16px 40px -20px rgba(5, 3, 10, 0.9);
  text-decoration: none;
  color: var(--cosmos-lunar);
  text-align: center;
  transition: background-color var(--dur-spotlight) var(--ease-out-expo),
    box-shadow var(--dur-spotlight) var(--ease-out-expo),
    transform var(--dur-spotlight) var(--ease-out-expo);
}
.clock-link:hover {
  background: var(--cosmos-glass-fill-hover);
  transform: translateY(-1px);
  box-shadow: inset 0 1px 0 rgba(244, 242, 255, 0.22), inset 0 0 0 1px rgba(165, 180, 252, 0.22), 0 18px 44px -18px rgba(49, 46, 129, 0.9);
}
.clock-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--cosmos-lunar);
}
.clock-sub {
  font-size: var(--text-xs);
  color: var(--cosmos-slate);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 599px) {
  .clock-nav { padding: var(--space-2) 0; }
  .clock-ring, .clock-center { display: none; }
  .clock-list {
    aspect-ratio: auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto;
    align-items: stretch;
    gap: var(--space-2);
  }
  .clock-link { height: 100%; max-width: none; padding: var(--space-2); }
  .slot-12, .slot-3, .slot-6, .slot-9 { grid-column: auto; grid-row: auto; }
}
</style>
