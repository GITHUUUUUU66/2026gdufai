<script setup lang="ts">
const stars = [
  { cx: 28, cy: 42, r: 1.4, d: '0s' }, { cx: 64, cy: 26, r: 1.0, d: '0.7s' },
  { cx: 118, cy: 52, r: 1.6, d: '1.3s' }, { cx: 174, cy: 34, r: 1.2, d: '0.4s' },
  { cx: 222, cy: 62, r: 1.5, d: '1.9s' }, { cx: 48, cy: 132, r: 1.1, d: '1.1s' },
  { cx: 98, cy: 168, r: 1.7, d: '0.2s' }, { cx: 152, cy: 144, r: 1.2, d: '1.6s' },
  { cx: 204, cy: 184, r: 1.4, d: '0.9s' }, { cx: 36, cy: 248, r: 1.5, d: '2.1s' },
  { cx: 88, cy: 286, r: 1.1, d: '0.5s' }, { cx: 142, cy: 262, r: 1.8, d: '1.4s' },
  { cx: 196, cy: 304, r: 1.2, d: '0.8s' }, { cx: 238, cy: 236, r: 1.3, d: '1.7s' },
];
const constellation = [
  { cx: 54, cy: 214, r: 2.3 }, { cx: 92, cy: 192, r: 1.9 },
  { cx: 134, cy: 206, r: 2.5 }, { cx: 176, cy: 176, r: 2.0 }, { cx: 212, cy: 198, r: 1.8 },
];
</script>

<template>
  <aside class="showcase-pane" aria-hidden="true">
    <svg class="sky-art" viewBox="0 0 260 360" fill="none" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="meteor-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#c7e7ff" stop-opacity="0" />
          <stop offset="100%" stop-color="#e0e7ff" stop-opacity="0.9" />
        </linearGradient>
      </defs>
      <g class="star-field">
        <circle v-for="(s, i) in stars" :key="i" :cx="s.cx" :cy="s.cy" :r="s.r" fill="#e0e7ff"
          class="twinkle-star" :style="{ animationDelay: s.d }" />
      </g>
      <g class="constellation">
        <polyline points="54,214 92,192 134,206 176,176 212,198" stroke="rgba(199,231,255,0.28)"
          stroke-width="1" stroke-dasharray="3 3" />
        <line x1="134" y1="206" x2="142" y2="262" stroke="rgba(165,180,252,0.22)" stroke-width="1" />
        <circle v-for="(n, idx) in constellation" :key="idx" :cx="n.cx" :cy="n.cy" :r="n.r"
          fill="#c7e7ff" class="pulse-node" :style="{ animationDelay: `${idx * 0.45}s` }" />
      </g>
      <line x1="0" y1="0" x2="48" y2="30" stroke="url(#meteor-grad)" stroke-width="1.5" stroke-linecap="round" class="meteor meteor-a" />
      <line x1="0" y1="0" x2="38" y2="24" stroke="url(#meteor-grad)" stroke-width="1.2" stroke-linecap="round" class="meteor meteor-b" />
      <line x1="0" y1="0" x2="44" y2="28" stroke="url(#meteor-grad)" stroke-width="1.3" stroke-linecap="round" class="meteor meteor-c" />
    </svg>
    <svg class="orbit-art" viewBox="0 0 220 220" fill="none">
      <g class="orbit-cw">
        <circle cx="110" cy="110" r="96" stroke="currentColor" stroke-dasharray="4 6" stroke-opacity="0.48" />
        <circle cx="110" cy="14" r="3.6" fill="#c7e7ff" />
      </g>
      <g class="orbit-ccw">
        <circle cx="110" cy="110" r="66" stroke="currentColor" stroke-opacity="0.32" />
        <circle cx="176" cy="110" r="2.6" fill="#a5b4fc" />
        <circle cx="52" cy="143" r="1.8" fill="#c4b5fd" />
      </g>
    </svg>
    <div class="showcase-top">
      <div class="brand-row">
        <span class="harness-logo"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z" /></svg></span>
        <span class="brand-name">其喵理财助手</span>
      </div>
      <p class="showcase-title">在星空下，把每笔收支理得清清楚楚</p>
      <p class="showcase-desc">一句话、一张小票或一段语音，串联智能记账、消费统计与月度预算。</p>
    </div>
    <ul class="trust-list">
      <li><i class="dot-ice"></i><span>HttpOnly 会话持久化，支持多设备查看与远程踢出</span></li>
      <li><i class="dot-peri"></i><span>多账号账本严格隔离，亦兼容部署令牌直连</span></li>
    </ul>
  </aside>
</template>

<style scoped>
.showcase-pane { position: relative; overflow: hidden; padding: 28px; display: flex; flex-direction: column; justify-content: space-between; gap: var(--space-6); border-right: var(--border-width) solid var(--color-border); background: radial-gradient(circle at 20% 16%, rgba(139, 124, 246, 0.28), transparent 62%), radial-gradient(circle at 78% 76%, rgba(56, 189, 248, 0.14), transparent 56%), radial-gradient(circle at 84% 90%, rgba(49, 46, 129, 0.36), transparent 60%), var(--cosmos-deep); }
.sky-art { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.twinkle-star { animation: star-twinkle 3.6s ease-in-out infinite; }
.pulse-node { animation: node-pulse 3s ease-in-out infinite; }
.meteor { opacity: 0; transform-origin: 0 0; }
.meteor-a { animation: meteor-glide 7s linear 0.6s infinite; }
.meteor-b { animation: meteor-glide 9.5s linear 3.4s infinite; }
.meteor-c { animation: meteor-glide-low 11s linear 5.8s infinite; }
.orbit-art { position: absolute; right: -88px; bottom: -88px; width: 270px; height: 270px; color: var(--cosmos-periwinkle); pointer-events: none; }
.orbit-cw { transform-origin: 110px 110px; animation: orbit-spin 72s linear infinite; }
.orbit-ccw { transform-origin: 110px 110px; animation: orbit-spin 48s linear reverse infinite; }
.showcase-top { position: relative; z-index: 1; display: flex; flex-direction: column; gap: var(--space-3); }
.brand-row { display: inline-flex; align-items: center; gap: 10px; }
.harness-logo { width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(135deg, rgba(165, 180, 252, 0.22), rgba(139, 124, 246, 0.16)); border: var(--border-width) solid rgba(199, 231, 255, 0.26); color: var(--cosmos-ice); box-shadow: 0 0 20px rgba(165, 180, 252, 0.2); }
.brand-name { font-size: var(--text-sm); font-weight: 600; color: var(--cosmos-lunar); }
.showcase-title { margin: 8px 0 0; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 600; line-height: 1.38; letter-spacing: -0.02em; color: var(--cosmos-lunar); }
.showcase-desc { margin: 0; font-size: var(--text-xs); line-height: 1.55; color: var(--cosmos-slate); }
.trust-list { position: relative; z-index: 1; list-style: none; margin: 0; padding: var(--space-4) 0 0; border-top: var(--border-width) solid var(--color-border); display: flex; flex-direction: column; gap: 10px; font-size: var(--text-xs); color: var(--cosmos-slate); line-height: 1.5; }
.trust-list li { display: flex; align-items: flex-start; gap: 8px; }
.trust-list i { width: 6px; height: 6px; border-radius: 50%; margin-top: 6px; flex-shrink: 0; }
.dot-ice { background: var(--cosmos-ice); } .dot-peri { background: var(--cosmos-periwinkle); }
@keyframes star-twinkle { 0%, 100% { opacity: 0.28; transform: scale(0.9); } 50% { opacity: 0.98; transform: scale(1.15); } }
@keyframes node-pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes meteor-glide { 0% { opacity: 0; transform: translate(20px, 28px); } 10% { opacity: 0.92; } 28% { opacity: 0; transform: translate(195px, 138px); } 100% { opacity: 0; transform: translate(195px, 138px); } }
@keyframes meteor-glide-low { 0% { opacity: 0; transform: translate(42px, 128px); } 10% { opacity: 0.85; } 26% { opacity: 0; transform: translate(225px, 242px); } 100% { opacity: 0; transform: translate(225px, 242px); } }
@keyframes orbit-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@media (max-width: 767px) { .showcase-pane { display: none; } }
@media (prefers-reduced-motion: reduce) { .twinkle-star, .pulse-node, .meteor, .orbit-cw, .orbit-ccw { animation: none; } }
</style>
