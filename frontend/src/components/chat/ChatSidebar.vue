<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useAuthSession } from '../../composables/useAuthSession';
import type { ChatThread } from '../../composables/useChatSessions';

const props = defineProps<{
  collapsed: boolean;
  mobileOpen: boolean;
  motionPaused: boolean;
  sessions: ChatThread[];
  activeSessionId: string;
}>();

const emit = defineEmits<{
  toggleCollapse: [];
  closeMobile: [];
  newChat: [];
  selectChat: [id: string];
  deleteChat: [id: string];
  toggleMotion: [];
}>();

const mobileQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(max-width: 767px)')
  : null;
const isMobileLayout = ref(mobileQuery ? mobileQuery.matches : true);
const mobileDrawerOpen = computed(() => props.mobileOpen && isMobileLayout.value);

function syncMobileLayout(event: MediaQueryListEvent): void {
  isMobileLayout.value = event.matches;
  if (!event.matches && props.mobileOpen) emit('closeMobile');
}

onMounted(() => { mobileQuery?.addEventListener?.('change', syncMobileLayout); });
onBeforeUnmount(() => { mobileQuery?.removeEventListener?.('change', syncMobileLayout); });

function onCollapseClick(): void {
  if (mobileDrawerOpen.value) { emit('closeMobile'); return; }
  emit('toggleCollapse');
}

const auth = useAuthSession();
const featureLinks = [
  { path: '/capture', label: '智能记账' },
  { path: '/transactions', label: '账单明细' },
  { path: '/stats', label: '消费统计' },
  { path: '/budget', label: '月度预算' },
];
</script>

<template>
  <div v-if="mobileDrawerOpen" class="mobile-mask" aria-hidden="true" @click="emit('closeMobile')"></div>
  <aside class="chat-sidebar" :class="{ 'is-collapsed': collapsed, 'is-mobile-open': mobileDrawerOpen }" aria-label="工作台侧边栏">
    <div class="side-top">
      <RouterLink to="/" class="brand-link" aria-current="page">
        <span class="brand-star" aria-hidden="true">✦</span>
        <span class="brand-name">其喵理财助手</span>
      </RouterLink>
      <button type="button" class="side-icon-btn" :title="mobileDrawerOpen ? '关闭侧边栏' : '折叠侧边栏'" :aria-label="mobileDrawerOpen ? '关闭侧边栏' : '折叠侧边栏'" @click="onCollapseClick">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" />
        </svg>
      </button>
    </div>

    <button type="button" class="new-chat-btn" @click="emit('newChat'); emit('closeMobile')">
      <span>+ 新对话</span>
    </button>

    <nav class="side-nav" aria-label="功能入口">
      <p class="side-label">账本工作区</p>
      <RouterLink v-for="item in featureLinks" :key="item.path" :to="item.path" class="side-link">
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>

    <div class="history-box">
      <p class="side-label">对话历史</p>
      <ul class="history-list">
        <li v-for="item in sessions" :key="item.id" class="history-item" :class="{ 'is-active': item.id === activeSessionId }">
          <button type="button" class="history-btn" @click="emit('selectChat', item.id); emit('closeMobile')">
            {{ item.title }}
          </button>
          <button v-if="sessions.length > 1" type="button" class="del-btn" aria-label="删除对话" @click="emit('deleteChat', item.id)">×</button>
        </li>
      </ul>
    </div>

    <div class="side-foot">
      <button type="button" class="motion-btn" :aria-pressed="motionPaused" @click="emit('toggleMotion')">
        {{ motionPaused ? '恢复星空动效' : '暂停星空动效' }}
      </button>
      <button type="button" class="account-btn" @click="auth.openLogin()">
        <span class="acc-avatar" aria-hidden="true">{{ auth.avatarInitial.value }}</span>
        <span class="acc-meta">
          <strong>{{ auth.displayName.value }}</strong>
          <small>{{ auth.modeLabel.value }}</small>
        </span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.mobile-mask { display: none; }
.chat-sidebar { width: 16.5rem; height: 100dvh; position: sticky; top: 0; display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3); background: var(--color-sidebar-bg); border-right: var(--border-width) solid rgba(244, 242, 255, 0.08); backdrop-filter: blur(22px); color: var(--cosmos-lunar); flex-shrink: 0; z-index: 20; transition: width var(--motion-base) ease; }
.chat-sidebar.is-collapsed { display: none; }
.side-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.brand-link { display: inline-flex; align-items: center; gap: 8px; text-decoration: none; color: var(--cosmos-lunar); font-weight: 700; font-size: var(--text-sm); min-height: 36px; }
.brand-star { color: var(--cosmos-ice); }
.side-icon-btn { width: 34px; height: 34px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-slate); display: grid; place-items: center; cursor: pointer; }
.new-chat-btn { min-height: 40px; padding: 8px 12px; border-radius: var(--radius-md); border: var(--border-width) solid rgba(165, 180, 252, 0.28); background: rgba(165, 180, 252, 0.14); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); font-weight: 600; text-align: left; cursor: pointer; }
.side-label { margin: 0 0 4px; padding: 0 6px; font-size: 11px; color: var(--cosmos-slate); letter-spacing: 0.06em; }
.side-nav { display: flex; flex-direction: column; gap: 2px; }
.side-link { display: flex; align-items: center; min-height: 36px; padding: 6px 10px; border-radius: var(--radius-md); text-decoration: none; color: var(--cosmos-lunar); font-size: var(--text-sm); }
.side-link:hover { background: rgba(255, 255, 255, 0.06); }
.side-link.is-sub { color: var(--cosmos-ice); font-size: var(--text-xs); }
.history-box { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.history-list { margin: 0; padding: 0; list-style: none; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.history-item { display: flex; align-items: center; border-radius: var(--radius-md); }
.history-item.is-active { background: rgba(255, 255, 255, 0.08); }
.history-btn { flex: 1; min-width: 0; min-height: 34px; padding: 6px 10px; border: 0; background: transparent; color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.del-btn { border: 0; background: transparent; color: var(--cosmos-slate); cursor: pointer; padding: 4px 8px; }
.side-foot { display: flex; flex-direction: column; gap: 6px; padding-top: var(--space-2); border-top: var(--border-width) solid var(--color-border); }
.motion-btn { min-height: 34px; padding: 6px 10px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.03); color: var(--cosmos-slate); font: inherit; font-size: var(--text-xs); cursor: pointer; text-align: left; }
.account-btn { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 8px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-lunar); font: inherit; text-align: left; cursor: pointer; }
.acc-avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: rgba(165, 180, 252, 0.25); color: var(--cosmos-ice); font-size: var(--text-xs); font-weight: 700; flex-shrink: 0; }
.acc-meta { display: flex; flex-direction: column; min-width: 0; }
.acc-meta strong { font-size: var(--text-xs); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acc-meta small { font-size: 11px; color: var(--cosmos-slate); }
@media (max-width: 767px) {
  .mobile-mask { display: block; position: fixed; inset: 0; background: rgba(3, 2, 8, 0.6); z-index: 38; }
  .chat-sidebar, .chat-sidebar.is-collapsed { display: none; position: fixed; left: 0; top: 0; bottom: 0; z-index: 40; width: min(82vw, 18rem); }
  .chat-sidebar.is-mobile-open { display: flex; }
  .side-icon-btn { width: var(--size-touch); height: var(--size-touch); }
}
</style>
