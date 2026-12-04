<script setup lang="ts">
import { ref } from 'vue';
import { useAuthSession } from '../composables/useAuthSession';

interface NavItem {
  path: string;
  label: string;
  shortLabel: string;
  badge: string;
}

defineProps<{ active: string }>();

const auth = useAuthSession();
const collapsed = ref(false);
const navItems: NavItem[] = [
  { path: '/', label: '首页', shortLabel: '首页', badge: '✦' },
  { path: '/capture', label: '智能记账', shortLabel: '记账', badge: '✎' },
  { path: '/transactions', label: '账单明细', shortLabel: '账单', badge: '▤' },
  { path: '/stats', label: '消费统计', shortLabel: '统计', badge: '◔' },
  { path: '/budget', label: '月度预算', shortLabel: '预算', badge: '◎' },
];
</script>

<template>
  <aside class="side-nav-bar" :class="{ 'is-collapsed': collapsed }" aria-label="侧边主导航">
    <div class="side-head">
      <RouterLink to="/" custom v-slot="{ href, navigate }">
        <a :href="href" class="brand" aria-label="其喵理财助手首页" @click="navigate">
          <span class="brand-star" aria-hidden="true">✦</span>
          <span class="brand-text">其喵理财助手</span>
        </a>
      </RouterLink>
      <button
        type="button"
        class="collapse-btn"
        :aria-label="collapsed ? '展开侧边栏' : '收起侧边栏'"
        :title="collapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="collapsed = !collapsed"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />
        </svg>
      </button>
    </div>

    <nav class="nav-inner" aria-label="主导航">
      <div class="links">
        <RouterLink
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="nav-link"
          :class="{ 'is-active': active === item.path }"
          :aria-label="item.label"
          :title="item.label"
          :aria-current="active === item.path ? 'page' : undefined"
        >
          <span class="nav-icon" aria-hidden="true">{{ item.badge }}</span>
          <span class="label-full">{{ item.label }}</span>
          <span class="label-short" aria-hidden="true">{{ item.shortLabel }}</span>
        </RouterLink>
      </div>
    </nav>

    <div class="side-foot">
      <button type="button" class="auth-chip" aria-label="登录或切换账号" @click="auth.openLogin()">
        <span class="auth-avatar" aria-hidden="true">{{ auth.avatarInitial.value }}</span>
        <span class="auth-meta">
          <strong class="auth-name">{{ auth.authenticated.value ? auth.displayName.value : '登录' }}</strong>
          <small class="auth-mode">{{ auth.modeLabel.value }}</small>
        </span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.side-nav-bar {
  width: 15.5rem;
  height: 100dvh;
  position: sticky;
  top: 0;
  flex-shrink: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  background: var(--color-sidebar-bg);
  border-right: var(--border-width) solid rgba(244, 242, 255, 0.08);
  backdrop-filter: blur(22px);
  color: var(--cosmos-lunar);
  transition: width var(--motion-base) ease;
}
.side-nav-bar.is-collapsed { width: 4.5rem; align-items: center; padding: var(--space-3) var(--space-2); }
.side-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; }
.side-nav-bar.is-collapsed .side-head { flex-direction: column; }
.brand { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; font-weight: 700; font-size: var(--text-sm); color: var(--cosmos-lunar); text-decoration: none; white-space: nowrap; overflow: hidden; }
.brand-star { color: var(--cosmos-ice); flex-shrink: 0; }
.collapse-btn { width: 34px; height: 34px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-slate); display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }
.nav-inner { flex: 1; min-height: 0; width: 100%; overflow-y: auto; }
.links { display: flex; flex-direction: column; gap: 6px; }
.nav-link { display: flex; align-items: center; gap: 10px; min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); text-decoration: none; color: var(--cosmos-slate); font-size: var(--text-sm); white-space: nowrap; transition: background-color var(--motion-fast) ease, color var(--motion-fast) ease; }
.nav-link:hover { background: rgba(255, 255, 255, 0.06); color: var(--cosmos-lunar); }
.nav-link.is-active { background: var(--color-primary); color: var(--color-primary-contrast); font-weight: 600; }
.nav-icon { width: 18px; text-align: center; flex-shrink: 0; }
.side-nav-bar.is-collapsed .brand-text,
.side-nav-bar.is-collapsed .label-full,
.side-nav-bar.is-collapsed .auth-meta { display: none; }
.side-nav-bar.is-collapsed .nav-link { justify-content: center; padding: var(--space-2); }
.side-foot { width: 100%; padding-top: var(--space-2); border-top: var(--border-width) solid var(--color-border); }
.auth-chip { width: 100%; display: flex; align-items: center; gap: 8px; min-height: var(--size-touch); padding: 6px 8px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; text-align: left; }
.side-nav-bar.is-collapsed .auth-chip { justify-content: center; padding: 6px; }
.auth-avatar { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: rgba(165, 180, 252, 0.24); color: var(--cosmos-ice); font-weight: 700; font-size: 11px; flex-shrink: 0; }
.auth-meta { display: flex; flex-direction: column; min-width: 0; }
.auth-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.auth-mode { font-size: 11px; color: var(--cosmos-slate); }
.label-short { display: none; }

@media (max-width: 767px) {
  .side-nav-bar, .side-nav-bar.is-collapsed {
    width: 100%;
    height: auto;
    position: sticky;
    top: 0;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-2) var(--space-3);
    border-right: 0;
    border-bottom: var(--border-width) solid var(--color-border);
    backdrop-filter: none;
    background: rgba(8, 6, 18, 0.96);
  }
  .side-head { width: auto; flex-direction: row; }
  .collapse-btn, .auth-meta, .nav-icon, .label-full { display: none; }
  .side-foot { width: auto; padding-top: 0; border-top: 0; }
  .auth-chip { width: auto; padding: 4px 8px; border-radius: var(--radius-pill); }
  .nav-inner { flex: none; width: auto; }
  .links {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 25;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0;
    padding: var(--space-1) var(--space-1) env(safe-area-inset-bottom, 0px);
    background: rgba(7, 5, 16, 0.94);
    border-top: var(--border-width) solid rgba(244, 242, 255, 0.08);
    box-shadow: 0 -16px 32px rgba(5, 3, 10, 0.55);
  }
  .nav-link { width: 100%; min-width: 0; justify-content: center; padding: var(--space-2) var(--space-1); font-size: var(--text-xs); border-radius: var(--radius-sm); }
  .label-short { display: inline; }
}
</style>
