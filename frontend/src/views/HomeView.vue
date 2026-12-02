<script setup lang="ts">
import { onMounted, ref } from 'vue';
import HomeClockNav from '../components/HomeClockNav.vue';
import HomeCosmos from '../components/HomeCosmos.vue';

const motionPaused = ref(false);

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    motionPaused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
});

const capabilities = [
  '多模态记账：支持一句话、小票图片或语音录入，先核对再入库。',
  '账单明细：按分类与记录类型筛选，默认收起次要字段保持列表清爽。',
  '消费统计：先看核心收支摘要，按需切换分类占比或近 7 天趋势。',
  '月度预算：总预算进度置顶，接近与超支阈值清晰区分提醒。',
];
</script>

<template>
  <section class="home-page" :class="{ 'is-motion-paused': motionPaused }">
    <HomeCosmos :paused="motionPaused" />
    <div class="hero-card">
      <div class="hero-copy">
        <p class="eyebrow">个人记账与消费分析</p>
        <h1 class="hero-title">其喵理财助手</h1>
        <p class="hero-desc">一句话、一张小票，记清每一笔。</p>
        <RouterLink to="/capture" class="btn-primary">开始记账</RouterLink>
      </div>
      <HomeClockNav />
    </div>

    <div class="cosmos-controls">
      <span class="cosmos-hint">移动光标引动星轨 · 拖拽旋转星盘 · 点击泛起星尘</span>
      <button
        type="button"
        class="motion-toggle"
        :aria-pressed="motionPaused"
        @click="motionPaused = !motionPaused"
      >
        {{ motionPaused ? '恢复星空动效' : '暂停星空动效' }}
      </button>
    </div>

    <details class="capability-note">
      <summary>了解四个核心功能（按需展开）</summary>
      <ul>
        <li v-for="item in capabilities" :key="item">{{ item }}</li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.home-page { display: flex; flex-direction: column; gap: var(--space-5); padding: var(--space-4); }
.hero-card {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  align-items: center;
  gap: var(--space-8);
  min-height: min(64vh, 520px);
  padding: var(--space-5) 0;
}
.hero-copy { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-4); }
.eyebrow { margin: 0; font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.2em; color: var(--cosmos-slate); }
.hero-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(36px, 3.2vw + 20px, 60px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: var(--cosmos-title-tracking);
  color: var(--cosmos-lunar);
  text-shadow: 0 0 48px rgba(165, 180, 252, 0.2);
}
.hero-desc { margin: 0; max-width: 26em; font-size: var(--text-lg); color: var(--cosmos-slate); }
.btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--size-touch);
  margin-top: var(--space-2);
  padding: var(--space-2) var(--space-6);
  border-radius: var(--radius-pill);
  background: var(--cta-night);
  color: var(--cosmos-mid);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-decoration: none;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 0 0 1px rgba(244, 242, 255, 0.18), 0 12px 40px -12px rgba(165, 180, 252, 0.55);
  transition: transform var(--dur-spotlight) var(--ease-out-expo), box-shadow var(--dur-spotlight) var(--ease-out-expo);
}
.btn-primary:hover {
  transform: translateY(-1px);
  box-shadow: inset 0 1px 0 #fff, 0 0 0 1px rgba(244, 242, 255, 0.3), 0 16px 48px -10px rgba(199, 231, 255, 0.6);
}
.cosmos-controls {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--cosmos-glass-fill);
  -webkit-backdrop-filter: blur(var(--cosmos-glass-blur));
  backdrop-filter: blur(var(--cosmos-glass-blur));
  box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), inset 0 0 0 1px var(--cosmos-glass-edge-dim);
}
.cosmos-hint { font-size: var(--text-xs); color: var(--cosmos-slate); }
.motion-toggle {
  min-height: var(--size-touch);
  padding: var(--space-1) var(--space-4);
  border: 0;
  border-radius: var(--radius-pill);
  background: rgba(165, 180, 252, 0.12);
  color: var(--cosmos-lunar);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(244, 242, 255, 0.16), inset 0 0 0 1px rgba(165, 180, 252, 0.24);
  transition: background-color var(--dur-spotlight) var(--ease-out-expo);
}
.motion-toggle:hover { background: rgba(165, 180, 252, 0.22); }
.home-page.is-motion-paused :deep(.clock-ring::before) { animation-play-state: paused; }
.capability-note {
  position: relative;
  z-index: 1;
  border-radius: var(--radius-lg);
  padding: var(--space-3) var(--space-4);
  color: var(--cosmos-lunar);
  background: var(--cosmos-glass-fill);
  -webkit-backdrop-filter: blur(var(--cosmos-glass-blur));
  backdrop-filter: blur(var(--cosmos-glass-blur));
  box-shadow: inset 0 1px 0 var(--cosmos-glass-edge-spec), inset 0 0 0 1px var(--cosmos-glass-edge-dim);
}
.capability-note summary { cursor: pointer; min-height: var(--size-touch); display: flex; align-items: center; font-size: var(--text-sm); font-weight: 600; }
.capability-note ul { margin: var(--space-2) 0 0; padding-left: var(--space-5); display: grid; gap: var(--space-2); font-size: var(--text-sm); color: var(--cosmos-slate); }
@media (max-width: 767px) {
  .home-page { padding: var(--space-3); gap: var(--space-4); }
  .hero-card { grid-template-columns: 1fr; min-height: auto; gap: var(--space-6); padding: var(--space-4) 0 var(--space-2); }
  .hero-copy { align-items: stretch; }
  .btn-primary { width: 100%; }
  .cosmos-controls { padding: var(--space-2) var(--space-3); }
  .motion-toggle { width: 100%; }
}
</style>
