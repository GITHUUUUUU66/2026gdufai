<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import {
  confirmBudgetEmailCode, getBudgetEmailSettings, requestBudgetEmailCode, setBudgetEmailEnabled,
  type BudgetEmailSettings
} from '../api/budget-email';
import { useAuthSession } from '../composables/useAuthSession';

const auth = useAuthSession();
const open = ref(false);
const settings = ref<BudgetEmailSettings | null>(null);
const email = ref('');
const code = ref('');
const busy = ref(false);
const error = ref('');
const status = ref('');
let controller: AbortController | undefined;
let polling = false;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let remainingChecks = 40;

function cancel(): void {
  clearTimeout(refreshTimer);
  controller?.abort();
  controller = undefined;
  busy.value = false;
}

async function run(
  load: (signal: AbortSignal) => Promise<BudgetEmailSettings>,
  success = '',
  background = false
): Promise<void> {
  if (controller) {
    if (background || !polling) return;
    cancel();
  }
  clearTimeout(refreshTimer);
  if (!background) {
    busy.value = true;
    error.value = '';
    status.value = '';
    remainingChecks = 40;
  }
  const current = new AbortController();
  controller = current;
  polling = background;
  try {
    const result = await load(current.signal);
    if (current.signal.aborted) return;
    settings.value = result;
    if (!background && load === getBudgetEmailSettings) email.value = result.pendingEmail ?? '';
    if (success) status.value = success;
    if (result.verificationStatus === 'sending' && remainingChecks-- > 0) {
      refreshTimer = setTimeout(() => { void run(getBudgetEmailSettings, '', true); }, 1500);
    }
  } catch (err: unknown) {
    if (current.signal.aborted) return;
    if (background && remainingChecks-- > 0) {
      refreshTimer = setTimeout(() => { void run(getBudgetEmailSettings, '', true); }, 1500);
    } else {
      error.value = err instanceof Error ? err.message : '邮件设置请求失败，请重试';
    }
  } finally {
    if (controller === current) {
      controller = undefined;
      busy.value = false;
    }
  }
}

function requestCode(): void {
  void run(signal => requestBudgetEmailCode(email.value, signal));
}

function confirmCode(): void {
  const submittedCode = code.value;
  code.value = '';
  void run(signal => confirmBudgetEmailCode(submittedCode, signal), '邮箱已验证并绑定。');
}

function toggleEnabled(): void {
  const next = !settings.value?.enabled;
  void run(signal => setBudgetEmailEnabled(next, signal), next ? '邮件提醒已开启。' : '邮件提醒已关闭。');
}

watch([open, auth.accountIdentity, auth.sessionId], () => {
  cancel();
  settings.value = null;
  email.value = '';
  code.value = '';
  error.value = '';
  status.value = '';
  if (open.value && auth.authMode.value === 'cookie' && !auth.isMock.value) void run(getBudgetEmailSettings);
}, { flush: 'sync' });
onBeforeUnmount(cancel);
</script>

<template>
  <details class="mail-card" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>邮件提醒</summary>
    <div class="mail-content">
      <p v-if="auth.isMock.value">演示模式不会发送真实邮件。</p>
      <div v-else-if="auth.authMode.value !== 'cookie'" class="mail-row">
        <p>请登录账号后绑定个人邮箱。</p>
        <button type="button" @click="auth.openLogin('login')">登录</button>
      </div>
      <p v-else-if="!settings && busy" role="status">正在读取邮件设置…</p>
      <template v-else-if="settings">
        <p v-if="!settings.available" role="status">服务器暂未配置邮件服务。</p>
        <p v-if="settings.email">已绑定 <strong>{{ settings.email }}</strong></p>
        <p v-else-if="settings.usesServerDefault">可使用管理员配置的收件邮箱。</p>
        <div v-if="settings.email || settings.usesServerDefault" class="mail-row">
          <p>预算邮件提醒{{ settings.enabled ? '已开启' : '已关闭' }}</p>
          <button type="button" role="switch" aria-label="预算邮件提醒" :aria-checked="settings.enabled"
            :disabled="busy || (!settings.available && !settings.enabled)" @click="toggleEnabled">
            {{ settings.enabled ? '关闭邮件提醒' : '开启邮件提醒' }}
          </button>
        </div>
        <form v-if="settings.available" class="mail-row" @submit.prevent="requestCode">
          <label for="budget-notification-email">{{ settings.email ? '新收件邮箱' : '收件邮箱' }}</label>
          <input id="budget-notification-email" v-model.trim="email" type="email" autocomplete="email"
            maxlength="254" placeholder="name@example.com" required />
          <button type="submit" :disabled="busy || !email">{{ settings.pendingEmail ? '重新发送验证码' : '发送验证码' }}</button>
        </form>
        <div v-if="settings.available && settings.pendingEmail">
          <p v-if="settings.verificationStatus === 'sending'" role="status">正在给 {{ settings.pendingEmail }} 发送验证码…</p>
          <p v-else-if="settings.verificationStatus === 'failed'" role="alert">验证码发送失败，请稍后重新发送。</p>
          <template v-else>
            <p role="status">验证码已发送至 {{ settings.pendingEmail }}，10 分钟内有效。</p>
            <form class="mail-row" @submit.prevent="confirmCode">
              <label for="budget-notification-code">邮箱验证码</label>
              <input id="budget-notification-code" v-model.trim="code" type="text" inputmode="numeric"
                autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required />
              <button type="submit" :disabled="busy || !/^[0-9]{6}$/.test(code)">验证并绑定</button>
            </form>
          </template>
        </div>
      </template>
      <p v-if="status" role="status">{{ status }}</p>
      <div v-if="error" class="mail-row">
        <p class="mail-error" role="alert">{{ error }}</p>
        <button v-if="!settings" type="button" :disabled="busy" @click="run(getBudgetEmailSettings)">重试</button>
      </div>
    </div>
  </details>
</template>

<style scoped>
.mail-card { padding: var(--space-3) var(--space-4); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); }
summary { min-height: var(--size-touch); line-height: var(--size-touch); cursor: pointer; font-weight: 600; }
.mail-content { display: grid; gap: var(--space-3); padding-bottom: var(--space-2); }
.mail-content p { margin: 0; overflow-wrap: anywhere; }
.mail-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.mail-row input, .mail-row button { box-sizing: border-box; min-height: var(--size-touch); padding: var(--space-1) var(--space-2); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); font: inherit; }
.mail-row input { min-width: 0; max-width: 100%; color: var(--color-text); background: var(--color-input-bg); }
.mail-row button { color: var(--color-text); background: var(--color-surface-muted); cursor: pointer; }
.mail-row button:disabled { opacity: .55; cursor: default; }
.mail-error { color: var(--color-danger); }
@media (max-width: 480px) { .mail-row input { width: 100%; } }
</style>
