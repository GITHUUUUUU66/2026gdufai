<script setup lang="ts">
import { computed, onMounted, provide, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppNav from './components/AppNav.vue';
import AuthHarnessModal from './components/AuthHarnessModal.vue';
import AssistantFloatWindow from './components/AssistantFloatWindow.vue';
import HomeCosmos from './components/HomeCosmos.vue';
import { captureContextKey, resetCaptureForAccountSwitch } from './composables/useCaptureFlow';
import { resetCategories } from './composables/useCategories';
import { assistantChatKey, createAssistantChat } from './composables/useAssistantChat';
import { useAuthSession } from './composables/useAuthSession';
import { nowIso } from './utils/datetime';
import { createUuid } from './utils/uuid';

const auth = useAuthSession();
const sessionId = createUuid();
provide(captureContextKey, () => {
  const sentAt = nowIso();
  return { sessionId, userId: auth.currentUserId.value, sentAt, chatAt: sentAt };
});

const openAccessPanel = () => {
  if (auth.authRequired.value && auth.authMode.value === 'cookie') {
    auth.markSessionExpired();
    return;
  }
  auth.openLogin(auth.authRequired.value ? 'login' : 'token');
};
provide('openAccessPanel', openAccessPanel);
const assistantChat = createAssistantChat(openAccessPanel);
provide(assistantChatKey, assistantChat);

onMounted(() => {
  if (!auth.isMock.value && typeof window !== 'undefined') void auth.bootstrap();
});

const route = useRoute();
const router = useRouter();
const activePath = computed(() => route.path);
const isHome = computed(() => route.path === '/');
const hideFloatWindow = computed(() => isHome.value || route.name === 'stats');
const keepAuthMounted = computed(() => !auth.isMock.value && route.meta.requiresApi !== false);

watch(() => auth.accountIdentity.value, (next, prev) => {
  const sameUserTokenUnlock = Boolean(prev?.startsWith('anon:') && next.startsWith('auth:token:') && prev.split(':')[2] === next.split(':')[2]);
  if (!sameUserTokenUnlock) resetCaptureForAccountSwitch();
  resetCategories();
  assistantChat.resetAll();
});

watch(() => route.query.auth, (mode) => {
  if (mode === 'login') auth.openLogin();
}, { immediate: true });

watch(() => auth.modalOpen.value, (open) => {
  if (!open && route.query.auth === 'login') {
    const nextQuery = { ...route.query };
    delete nextQuery.auth;
    void router.replace({ path: route.path, query: nextQuery });
  }
});
</script>

<template>
  <div v-if="auth.gateLocked.value" class="app-shell is-home is-gated">
    <HomeCosmos :paused="false" />
    <AuthHarnessModal :keep-mounted="true" :gate-mode="true" />
  </div>
  <div v-else class="app-shell" :class="{ 'is-home': isHome }">
    <AppNav v-if="!isHome" :active="activePath" />
    <main class="app-main" :key="auth.accountIdentity.value">
      <RouterView />
    </main>
    <AuthHarnessModal :keep-mounted="keepAuthMounted" :gate-mode="false" />
    <AssistantFloatWindow :hidden="hideFloatWindow" />
  </div>
</template>

<style scoped>
.app-shell { min-height: 100dvh; }
.app-shell:not(.is-home) { display: flex; align-items: flex-start; }
.app-main { flex: 1; min-width: 0; width: 100%; max-width: min(100%, 68rem); margin: 0 auto; padding: var(--space-5); }

.app-shell.is-home:not(.is-gated),
.app-shell.is-home:not(.is-gated) .app-main { height: 100dvh; overflow: hidden; }
.app-shell.is-home .app-main { max-width: none; margin: 0; padding: 0; min-height: 100dvh; position: relative; z-index: 1; }

/* 全站配色由 tokens.css :root 统一提供；is-home 只负责首页增强层 */
.app-shell.is-home { position: relative; background: var(--bg-night); }

@media (max-width: 767px) {
  .app-shell:not(.is-home) { display: block; }
  .app-shell:not(.is-home) .app-main { padding: var(--space-4) var(--space-3) calc(var(--size-bottom-nav) + env(safe-area-inset-bottom, 0px) + 4.5rem); }
}
</style>
