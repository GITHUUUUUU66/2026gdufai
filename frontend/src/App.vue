<script setup lang="ts">
import { computed, provide, ref } from 'vue';
import { useRoute } from 'vue-router';
import AppNav from './components/AppNav.vue';
import ApiAccessPanel from './components/ApiAccessPanel.vue';
import AssistantFloatWindow from './components/AssistantFloatWindow.vue';
import { captureContextKey } from './composables/useCaptureFlow';
import { assistantChatKey, createAssistantChat } from './composables/useAssistantChat';
import { getDemoUserId, isMockEnabled } from './api/request';
import { nowIso } from './utils/datetime';

// 单用户演示身份由部署配置提供；同一应用生命周期内的会话标识保持稳定。
const sessionId = crypto.randomUUID();
provide(captureContextKey, () => {
  const sentAt = nowIso();
  return { sessionId, userId: getDemoUserId(), sentAt, chatAt: sentAt };
});

const accessPanelOpen = ref(false);
const openAccessPanel = () => { accessPanelOpen.value = true; };
provide('openAccessPanel', openAccessPanel);
provide(assistantChatKey, createAssistantChat(openAccessPanel));

const route = useRoute();
const activePath = computed(() => route.path);
const isHome = computed(() => route.path === '/');
const isStandaloneWindow = computed(() => route.path === '/assistant' && route.query.window === 'standalone');
const hideFloatWindow = computed(() => route.path === '/assistant');
const showApiPanel = computed(() => !isMockEnabled() && route.meta.requiresApi !== false);
</script>

<template>
  <div class="app-shell" :class="{ 'is-home': isHome, 'is-standalone-window': isStandaloneWindow }">
    <AppNav v-if="!isStandaloneWindow" :active="activePath" />
    <main class="app-main">
      <ApiAccessPanel v-if="showApiPanel" v-model:open="accessPanelOpen" />
      <RouterView />
    </main>
    <AssistantFloatWindow :hidden="hideFloatWindow" />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100dvh;
}

.app-main {
  max-width: var(--size-container);
  margin: 0 auto;
  padding: var(--space-5) var(--space-4);
}

.app-shell.is-standalone-window .app-main {
  max-width: 46rem;
  padding: var(--space-4) var(--space-3);
}

/* 全站配色由 tokens.css :root 统一提供；is-home 只负责首页增强层与顶栏羽化 */
.app-shell.is-home {
  position: relative;
  background: var(--bg-night);
}

/* 必须保留：形成层叠上下文，HomeCosmos 的 z-index:-1 才位于外壳背景之上 */
.app-shell.is-home .app-main {
  position: relative;
  z-index: 1;
}

/* 不要在此加 backdrop-filter / filter / transform：
   它们会创建包含块，使 AppNav 内部 position:fixed 的手机底部 tab 相对顶栏定位 */
.app-shell.is-home :deep(.nav-bar) {
  position: relative;
  z-index: 2;
  border-bottom-color: transparent;
  background: linear-gradient(180deg, rgba(5, 3, 10, 0.72), rgba(5, 3, 10, 0));
}

.app-shell.is-home :deep(.assistant-link) {
  background: var(--cosmos-glass-fill);
  border-color: rgba(244, 242, 255, 0.12);
  color: var(--cosmos-lunar);
}

.app-shell.is-home :deep(.nav-link.is-active),
.app-shell.is-home :deep(.assistant-link.is-active) {
  background: rgba(165, 180, 252, 0.14);
  border-color: transparent;
  color: var(--cosmos-lunar);
  box-shadow: inset 0 1px 0 rgba(244, 242, 255, 0.16);
}

@media (max-width: 767px) {
  .app-shell :deep(.links) {
    background: rgba(7, 5, 16, 0.92);
    border-top-color: rgba(244, 242, 255, 0.06);
    box-shadow: 0 -16px 32px rgba(5, 3, 10, 0.55);
  }
}

@media (max-width: 767px) {
  .app-main {
    padding: var(--space-4) var(--space-3) calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px) + var(--space-4));
  }
}
</style>
