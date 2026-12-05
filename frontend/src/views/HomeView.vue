<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue';
import { routeLocationKey } from 'vue-router';
import HomeCosmos from '../components/HomeCosmos.vue';
import ChatComposer from '../components/chat/ChatComposer.vue';
import ChatMessageStream from '../components/chat/ChatMessageStream.vue';
import ChatSidebar from '../components/chat/ChatSidebar.vue';
import { QUICK_PROMPTS, useAssistantChat } from '../composables/useAssistantChat';
import { useAuthSession } from '../composables/useAuthSession';

const motionPaused = ref(false);
const route = inject(routeLocationKey, null);
watch(() => route?.path, () => { mobileSidebarOpen.value = false; });
const sidebarCollapsed = ref(false);
const mobileSidebarOpen = ref(false);
const chat = useAssistantChat();
const auth = useAuthSession();
const isEmptyChat = computed(() => chat.messages.value.every(m => m.id === 'welcome'));

onMounted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    motionPaused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
});

const onSend = (preset?: string) => { void chat.send(preset); };
const onSendAttachment = (file: File, caption: string) => { void chat.sendAttachment(file, caption); };
</script>

<template>
  <section class="gpt-home" :class="{ 'is-motion-paused': motionPaused }">
    <HomeCosmos :paused="motionPaused" />

    <ChatSidebar
      :collapsed="sidebarCollapsed"
      :mobile-open="mobileSidebarOpen"
      :motion-paused="motionPaused"
      :sessions="chat.sessions.value"
      :active-session-id="chat.activeSessionId.value"
      @toggle-collapse="sidebarCollapsed = true"
      @close-mobile="mobileSidebarOpen = false"
      @new-chat="chat.newThread()"
      @select-chat="chat.selectThread($event)"
      @delete-chat="chat.deleteThread($event)"
      @toggle-motion="motionPaused = !motionPaused"
    />

    <div class="chat-stage">
      <header class="stage-top">
        <div class="stage-left">
          <button type="button" class="top-btn mobile-only" aria-label="打开菜单" @click="mobileSidebarOpen = true">☰</button>
          <button v-if="sidebarCollapsed" type="button" class="top-btn desktop-only" aria-label="展开侧边栏" @click="sidebarCollapsed = false">☰</button>
          <span class="model-pill">其喵 AI · {{ chat.isMock ? '演示工作台' : '智能记账对话' }}</span>
        </div>
        <div class="stage-right">
          <div v-if="!chat.isMock" class="mode-switch" role="radiogroup" aria-label="对话模式">
            <button type="button" :class="{ 'is-active': chat.mode.value === 'query' }" @click="chat.mode.value = 'query'">查账对话</button>
            <button type="button" :class="{ 'is-active': chat.mode.value === 'capture' }" @click="chat.mode.value = 'capture'">识别记账</button>
          </div>
          <button type="button" class="top-btn" @click="auth.openLogin()">{{ auth.authenticated.value ? auth.displayName.value : '登录' }}</button>
        </div>
      </header>

      <div v-if="isEmptyChat" class="welcome-center">
        <h1 class="welcome-title">今天想记一笔，还是查查账单？</h1>
        <p class="welcome-sub">一句话、一张小票或一段语音，在星空下记清每一笔。</p>
        <div class="composer-box is-hero">
          <ChatComposer v-model="chat.input.value" input-id="home-assistant-input" :busy="chat.busy.value" @submit="onSend()" @submit-attachment="onSendAttachment" @abort="chat.abort()" />
        </div>
        <div class="prompt-chips" aria-label="快捷示例">
          <button v-for="q in QUICK_PROMPTS" :key="q" type="button" class="prompt-chip" :disabled="chat.busy.value" @click="onSend(q)">{{ q }}</button>
        </div>
      </div>

      <template v-else>
        <div class="thread-wrap">
          <ChatMessageStream :messages="chat.messages.value" :busy="chat.busy.value" />
        </div>
        <div class="composer-dock">
          <div class="composer-box">
            <ChatComposer v-model="chat.input.value" input-id="home-assistant-input" :busy="chat.busy.value" @submit="onSend()" @submit-attachment="onSendAttachment" @abort="chat.abort()" />
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.gpt-home { position: relative; height: 100dvh; overflow: hidden; display: flex; width: 100%; }
.chat-stage { position: relative; z-index: 1; flex: 1; min-width: 0; height: 100dvh; overflow: hidden; display: flex; flex-direction: column; }
.stage-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); padding: var(--space-3) var(--space-4); }
.stage-left, .stage-right { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.model-pill { padding: 6px 12px; border-radius: var(--radius-pill); background: rgba(13, 10, 28, 0.56); border: var(--border-width) solid rgba(244, 242, 255, 0.12); color: var(--cosmos-lunar); font-size: var(--text-xs); font-weight: 600; backdrop-filter: blur(12px); }
.top-btn { min-height: 36px; padding: 6px 12px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(244, 242, 255, 0.16); background: rgba(13, 10, 28, 0.68); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.mode-switch { display: inline-flex; padding: 2px; border-radius: var(--radius-pill); background: rgba(13, 10, 28, 0.68); border: var(--border-width) solid var(--color-border); }
.mode-switch button { border: 0; padding: 5px 10px; border-radius: var(--radius-pill); background: transparent; color: var(--cosmos-slate); font: inherit; font-size: 11px; cursor: pointer; }
.mode-switch button.is-active { background: rgba(165, 180, 252, 0.22); color: var(--cosmos-lunar); font-weight: 600; }
.welcome-center { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-4); padding: var(--space-4); text-align: center; }
.welcome-title { margin: 0; font-family: var(--font-display); font-size: clamp(26px, 3vw + 12px, 40px); font-weight: 600; letter-spacing: -0.02em; color: var(--cosmos-lunar); text-shadow: 0 0 36px rgba(165, 180, 252, 0.25); }
.welcome-sub { margin: 0; font-size: var(--text-sm); color: var(--cosmos-slate); }
.composer-box { width: min(100%, 48rem); margin: 0 auto; }
.prompt-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 44rem; }
.prompt-chip { min-height: 36px; padding: 6px 14px; border-radius: var(--radius-pill); border: var(--border-width) solid rgba(244, 242, 255, 0.14); background: rgba(13, 10, 28, 0.62); backdrop-filter: blur(12px); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); cursor: pointer; }
.prompt-chip:hover { border-color: var(--cosmos-periwinkle); }
.thread-wrap { flex: 1; min-height: 0; width: min(100%, 48rem); margin: 0 auto; padding: 0 var(--space-4); display: flex; flex-direction: column; }
.composer-dock { flex-shrink: 0; position: sticky; bottom: 0; padding: var(--space-3) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom, 0px)); background: linear-gradient(180deg, transparent, rgba(5, 3, 10, 0.72) 45%); }
.mobile-only { display: none; }
@media (max-width: 767px) { .mobile-only { display: inline-grid; place-items: center; } .desktop-only { display: none; } .top-btn { min-height: var(--size-touch); min-width: var(--size-touch); } .stage-top { padding: var(--space-2) var(--space-3); } .thread-wrap, .composer-dock { padding-left: var(--space-3); padding-right: var(--space-3); } }
</style>
