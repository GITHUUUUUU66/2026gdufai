<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { setAccessToken } from '../api/access-token';
import { useAuthSession, type AuthTab } from '../composables/useAuthSession';
import { captureContextKey, useCaptureFlow } from '../composables/useCaptureFlow';
import AuthAccountForm from './auth/AuthAccountForm.vue';
import AuthLegacyForm from './auth/AuthLegacyForm.vue';
import AuthSessionsPanel from './auth/AuthSessionsPanel.vue';
import AuthStarShowcase from './auth/AuthStarShowcase.vue';

const props = withDefaults(defineProps<{ keepMounted?: boolean; gateMode?: boolean }>(), { keepMounted: false, gateMode: false });
const auth = useAuthSession();
const busy = ref(false);
const error = ref<string | null>(null);
const existingProvider = inject(captureContextKey, null);
const captureSnapshot = existingProvider ? useCaptureFlow().snapshot : null;

watch(() => captureSnapshot?.value.error, (err) => {
  if (typeof err === 'string' && err.startsWith('UNAUTHORIZED:')) {
    auth.openLogin(auth.authRequired.value ? 'login' : 'token', '登录状态已失效或缺少有效凭证，请重新验证。');
  }
}, { flush: 'sync' });

watch(() => [auth.modalOpen.value, props.gateMode] as const, ([open, gated]) => {
  if (open || gated) error.value = auth.statusHint.value || null;
}, { immediate: true });

const tabs = computed<Array<{ id: AuthTab; label: string }>>(() => {
  if (auth.isMock.value) return [{ id: 'demo', label: '本地演示' }, { id: 'token', label: '服务令牌' }];
  if (auth.authMode.value === 'cookie' && auth.authenticated.value) {
    return [{ id: 'sessions', label: '设备会话' }, { id: 'login', label: '切换账号' }, { id: 'token', label: '服务令牌' }];
  }
  const list: Array<{ id: AuthTab; label: string }> = [{ id: 'login', label: '账号登录' }];
  if (auth.allowRegister.value) list.push({ id: 'register', label: '注册账号' });
  if (auth.bearerEnabled.value || !auth.authRequired.value) list.push({ id: 'token', label: '服务令牌' });
  return list;
});

function switchTab(tab: AuthTab): void {
  auth.activeTab.value = tab;
  error.value = null;
  if (tab === 'sessions') void auth.loadSessions();
}

async function runBusy(action: () => Promise<{ ok: boolean; error?: string }>, fallback: string): Promise<void> {
  if (busy.value) return;
  busy.value = true; error.value = null;
  const res = await action();
  busy.value = false;
  if (!res.ok) error.value = res.error ?? fallback;
}

const onPasswordLogin = (u: string, p: string) => void runBusy(() => auth.loginWithPassword(u, p), '登录失败，请核对账号与密码。');
const onRegister = (u: string, p: string, n: string) => void runBusy(() => auth.register(u, p, n), '注册失败，请检查输入。');
const onTokenSubmit = (t: string) => void runBusy(() => auth.loginWithToken(t), '请核对访问令牌。');
const onEnterWithoutToken = () => void runBusy(() => auth.connectWithoutToken(), '需要访问凭证才能进入。');
function onDemoSubmit(nick: string): void { error.value = null; const res = auth.loginAsDemo(nick); if (!res.ok) error.value = res.error ?? '请输入演示昵称。'; }
function onKeydown(ev: KeyboardEvent): void { if (ev.key === 'Escape' && auth.modalOpen.value && !props.gateMode) auth.closeLogin(); }

onMounted(() => {
  if (!auth.isMock.value && !auth.modalOpen.value && !auth.authenticated.value) {
    auth.activeTab.value = auth.authRequired.value ? 'login' : 'token';
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div v-if="auth.modalOpen.value || props.keepMounted || props.gateMode" class="harness-backdrop"
    :class="{ 'is-gate': props.gateMode }" :hidden="!props.gateMode && !auth.modalOpen.value"
    role="dialog" aria-modal="true" aria-labelledby="harness-title" @click.self="!props.gateMode && auth.closeLogin()">
    <section class="harness-card">
      <AuthStarShowcase />
      <div class="form-pane">
        <header class="pane-head">
          <div class="head-meta">
            <div class="mobile-brand"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z" /></svg><span>其喵理财助手</span></div>
            <h2 id="harness-title">{{ props.gateMode ? '登录以解锁工作台' : '账号与会话管理' }}</h2>
            <p class="env-status" :class="{ 'is-real': !auth.isMock.value }"><i aria-hidden="true"></i><span>{{ auth.isMock.value ? '本地演示模式' : '全站安全门禁 · 真实服务端' }}</span></p>
          </div>
          <button v-if="!props.gateMode" type="button" class="close-btn" aria-label="关闭登录界面" @click="auth.closeLogin()"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg></button>
        </header>
        <div class="tabs" role="tablist" aria-label="认证方式">
          <button v-for="t in tabs" :key="t.id" type="button" role="tab" :aria-selected="auth.activeTab.value === t.id"
            class="tab-btn" :class="{ 'is-active': auth.activeTab.value === t.id }" @click="switchTab(t.id)">{{ t.label }}</button>
        </div>
        <AuthAccountForm v-if="auth.activeTab.value === 'login' || auth.activeTab.value === 'register'"
          :mode="auth.activeTab.value" :busy="busy" :error="error" :allow-register="auth.allowRegister.value"
          @submit-login="onPasswordLogin" @submit-register="onRegister" @switch-mode="switchTab" @clear-error="error = null" />
        <AuthSessionsPanel v-else-if="auth.activeTab.value === 'sessions'" />
        <AuthLegacyForm v-else :mode="auth.activeTab.value === 'demo' ? 'demo' : 'token'" :busy="busy" :error="error"
          :auth-required="auth.authRequired.value" :authenticated="auth.authenticated.value"
          :current-display-name="auth.displayName.value" :is-demo-mode="auth.authMode.value === 'demo'"
          @submit-token="onTokenSubmit" @enter-without-token="onEnterWithoutToken"
          @clear-token="setAccessToken(''); error = null" @submit-demo="onDemoSubmit" @logout="auth.logout()" />
        <footer class="mobile-foot">登录会话由服务端 HttpOnly Cookie 保护，可在「设备会话」中随时踢出。</footer>
      </div>
    </section>
  </div>
</template>

<style scoped>
.harness-backdrop { position: fixed; inset: 0; z-index: 60; display: flex; align-items: flex-start; justify-content: center; padding: var(--space-4); overflow-y: auto; background: radial-gradient(circle at 50% 24%, rgba(139, 124, 246, 0.16), transparent 55%), var(--color-modal-backdrop); backdrop-filter: blur(22px); }
.harness-backdrop.is-gate { background: radial-gradient(circle at 50% 24%, rgba(139, 124, 246, 0.14), transparent 58%), rgba(5, 3, 12, 0.48); backdrop-filter: blur(8px); }
.harness-backdrop[hidden] { display: none; }
.harness-card { margin: auto 0; width: min(100%, 49rem); min-height: 28.5rem; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); border-radius: 22px; overflow: hidden; background: var(--color-modal-bg); border: var(--border-width) solid rgba(165, 180, 252, 0.22); box-shadow: 0 28px 80px rgba(3, 2, 10, 0.85), inset 0 1px 0 rgba(244, 242, 255, 0.14); color: var(--cosmos-lunar); animation: harness-enter var(--motion-base) var(--ease-out-expo); }
.form-pane { padding: 28px; display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
.pane-head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-3); }
.head-meta { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.mobile-brand { display: none; align-items: center; gap: 6px; font-size: var(--text-xs); font-weight: 600; color: var(--cosmos-ice); }
h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 600; line-height: 1.3; color: var(--cosmos-lunar); }
.env-status { margin: 0; display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-xs); color: var(--cosmos-periwinkle); }
.env-status i { width: 6px; height: 6px; border-radius: 50%; background: var(--cosmos-periwinkle); box-shadow: 0 0 8px var(--cosmos-periwinkle); }
.env-status.is-real { color: var(--color-success); } .env-status.is-real i { background: var(--color-success); box-shadow: 0 0 8px var(--color-success); }
.close-btn { width: 34px; height: 34px; padding: 0; border-radius: 50%; border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); color: var(--cosmos-slate); display: grid; place-items: center; cursor: pointer; flex-shrink: 0; }
.close-btn:hover, :deep(.eye-btn:hover) { background: rgba(255, 255, 255, 0.1); color: var(--cosmos-lunar); }
.tabs { display: flex; gap: 4px; padding: 4px; border-radius: var(--radius-lg); background: rgba(255, 255, 255, 0.04); border: var(--border-width) solid var(--color-border); }
.tab-btn { flex: 1; min-height: 36px; border: 0; border-radius: var(--radius-md); background: transparent; color: var(--cosmos-slate); font: inherit; font-size: var(--text-xs); font-weight: 500; cursor: pointer; }
.tab-btn.is-active { background: rgba(165, 180, 252, 0.2); color: var(--cosmos-lunar); font-weight: 600; }
:deep(.harness-form) { display: flex; flex-direction: column; gap: var(--space-3); }
:deep(.lead) { margin: 0; font-size: var(--text-xs); line-height: 1.55; color: var(--cosmos-slate); }
:deep(.lead code) { font-family: var(--font-mono); color: var(--cosmos-ice); }
:deep(.field) { display: flex; flex-direction: column; gap: 6px; font-size: var(--text-xs); font-weight: 500; color: var(--cosmos-lunar); }
:deep(.field-head) { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
:deep(.link-btn) { border: 0; padding: 0; background: transparent; color: var(--cosmos-slate); font: inherit; font-size: var(--text-xs); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
:deep(.input-wrap) { position: relative; display: flex; align-items: center; }
:deep(.field input) { width: 100%; min-width: 0; min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border-radius: var(--radius-lg); border: var(--border-width) solid rgba(244, 242, 255, 0.16); background: var(--color-input-bg); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-sm); transition: border-color var(--motion-fast) ease, box-shadow var(--motion-fast) ease; }
:deep(.input-wrap input) { padding-right: 44px; }
:deep(.field input:focus) { outline: none; border-color: rgba(165, 180, 252, 0.65); box-shadow: 0 0 0 3px rgba(139, 124, 246, 0.22); }
:deep(.eye-btn) { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--radius-md); background: transparent; color: var(--cosmos-slate); display: grid; place-items: center; cursor: pointer; }
:deep(.alert-err) { margin: 0; padding: 10px var(--space-3); border-radius: var(--radius-lg); border: var(--border-width) solid rgba(243, 163, 163, 0.26); background: var(--color-danger-bg); color: var(--color-danger); font-size: var(--text-xs); line-height: 1.45; }
:deep(.status-note) { margin: 0; font-size: var(--text-xs); color: var(--cosmos-ice); line-height: 1.45; }
:deep(.primary-btn) { width: 100%; min-height: var(--size-touch); padding: var(--space-2) var(--space-4); border: 0; border-radius: var(--radius-lg); background: var(--cta-night); color: var(--cosmos-void); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; box-shadow: 0 8px 24px rgba(165, 180, 252, 0.16); }
:deep(.primary-btn:disabled) { opacity: 0.55; cursor: not-allowed; }
:deep(.divider) { display: flex; align-items: center; gap: var(--space-3); color: var(--cosmos-slate); font-size: var(--text-xs); }
:deep(.divider::before), :deep(.divider::after) { content: ""; flex: 1; height: 1px; background: var(--color-border); }
:deep(.secondary-btn) { width: 100%; min-height: 40px; padding: var(--space-2) var(--space-3); border-radius: var(--radius-lg); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.03); color: var(--cosmos-lunar); font: inherit; font-size: var(--text-xs); font-weight: 500; cursor: pointer; }
:deep(.secondary-btn:disabled) { opacity: 0.5; cursor: not-allowed; }
.mobile-foot { display: none; padding-top: var(--space-2); border-top: var(--border-width) solid var(--color-border); font-size: var(--text-xs); color: var(--cosmos-slate); text-align: center; }
@keyframes harness-enter { from { opacity: 0; transform: translateY(8px) scale(0.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
@media (max-width: 767px) { .harness-card { width: min(100%, 25rem); min-height: 0; grid-template-columns: 1fr; } .form-pane { padding: 22px 20px; } .mobile-brand { display: inline-flex; } :deep(.field input) { font-size: max(16px, var(--text-base)); } .mobile-foot { display: block; } }
@media (prefers-reduced-motion: reduce) { .harness-card { animation: none; } }
</style>
