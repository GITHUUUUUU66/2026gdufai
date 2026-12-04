<script setup lang="ts">
import { computed, ref } from 'vue';

const props = defineProps<{
  mode: 'login' | 'register';
  busy: boolean;
  error: string | null;
  allowRegister: boolean;
}>();

const emit = defineEmits<{
  submitLogin: [username: string, password: string];
  submitRegister: [username: string, password: string, nickname: string];
  switchMode: [mode: 'login' | 'register'];
  clearError: [];
}>();

const username = ref('');
const nickname = ref('');
const password = ref('');
const confirmPassword = ref('');
const showPassword = ref(false);
const localError = ref<string | null>(null);

const passwordRules = computed(() => [
  { id: 'len', label: '8–128 位', met: password.value.length >= 8 && password.value.length <= 128 },
  { id: 'alpha', label: '包含字母', met: /[a-zA-Z]/.test(password.value) },
  { id: 'digit', label: '包含数字', met: /\d/.test(password.value) },
  { id: 'nospace', label: '不含空白字符', met: password.value.length > 0 && !/\s/.test(password.value) },
]);
const allPasswordRulesMet = computed(() => passwordRules.value.every(rule => rule.met));

function onSubmit(): void {
  localError.value = null;
  emit('clearError');
  const u = username.value.trim();
  if (!u) { localError.value = '请输入用户名。'; return; }
  if (!password.value) { localError.value = '请输入密码。'; return; }
  if (props.mode === 'register') {
    if (!/^[a-zA-Z0-9_-]{3,32}$/.test(u)) {
      localError.value = '用户名须为 3–32 位字母、数字、下划线或短横线。';
      return;
    }
    if (!allPasswordRulesMet.value) {
      localError.value = '请先满足全部密码要求（8–128 位、含字母和数字、不含空白字符）。';
      return;
    }
    if (password.value !== confirmPassword.value) {
      localError.value = '两次输入的密码不一致。';
      return;
    }
    emit('submitRegister', u, password.value, nickname.value.trim());
    return;
  }
  emit('submitLogin', u, password.value);
}
</script>

<template>
  <form :id="mode === 'register' ? 'auth-register-form' : 'auth-login-form'" class="harness-form" @submit.prevent="onSubmit">
    <p class="lead">
      {{ mode === 'register' ? '创建独立记账账号（系统首个注册账号自动成为管理员），账单与预算数据按账号严格隔离。' : '使用账号与密码登录，由服务端签发 HttpOnly 持久化会话。' }}
    </p>
    <div class="field">
      <label for="auth-username">用户名</label>
      <input id="auth-username" :value="username" type="text" autocomplete="username"
        placeholder="3–32 位字母、数字、_ 或 -" spellcheck="false"
        @input="username = ($event.target as HTMLInputElement).value" />
    </div>
    <div v-if="mode === 'register'" class="field">
      <label for="auth-nickname">展示昵称（可选）</label>
      <input id="auth-nickname" :value="nickname" type="text" maxlength="24"
        placeholder="留空则默认使用用户名" @input="nickname = ($event.target as HTMLInputElement).value" />
    </div>
    <div class="field">
      <label for="auth-password">密码</label>
      <div class="input-wrap" :class="{ 'is-pw-ok': mode === 'register' && allPasswordRulesMet }">
        <input id="auth-password" :value="password" :type="showPassword ? 'text' : 'password'"
          :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
          :placeholder="mode === 'register' ? '8–128 位，需含字母与数字' : '输入登录密码'"
          :maxlength="mode === 'register' ? 128 : undefined"
          @input="password = ($event.target as HTMLInputElement).value" />
        <div class="input-actions">
          <span v-if="mode === 'register' && allPasswordRulesMet" id="auth-password-ok"
            class="pw-ok-badge" role="status" aria-label="密码已满足全部要求">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
          </span>
          <button type="button" class="eye-btn" :aria-label="showPassword ? '隐藏密码' : '显示密码'" :aria-pressed="showPassword" @click="showPassword = !showPassword">
            <svg v-if="showPassword" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-6.94" /><path d="M1 1l22 22" /><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.78 21.78 0 0 1-2.16 3.19" /></svg>
            <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
          </button>
        </div>
      </div>
      <ul v-if="mode === 'register'" class="pw-rules" aria-label="密码要求">
        <li v-for="rule in passwordRules" :key="rule.id" class="pw-rule" :class="{ 'is-met': rule.met }">
          <svg v-if="rule.met" viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
          <span v-else class="rule-dot" aria-hidden="true"></span>
          <span>{{ rule.label }}</span>
        </li>
      </ul>
    </div>
    <div v-if="mode === 'register'" class="field">
      <label for="auth-password-confirm">确认密码</label>
      <input id="auth-password-confirm" :value="confirmPassword" :type="showPassword ? 'text' : 'password'"
        autocomplete="new-password" placeholder="再次输入密码"
        @input="confirmPassword = ($event.target as HTMLInputElement).value" />
    </div>
    <p v-if="localError || error" class="alert-err" role="alert">{{ localError || error }}</p>
    <button type="submit" class="primary-btn" :disabled="busy">
      {{ busy ? '处理中…' : mode === 'register' ? '注册并进入工作台' : '登录并进入工作台' }}
    </button>
    <button v-if="mode === 'login' && allowRegister" type="button" class="secondary-btn" :disabled="busy"
      @click="localError = null; emit('switchMode', 'register')">还没有账号？立即注册</button>
    <button v-else-if="mode === 'register'" type="button" class="secondary-btn" :disabled="busy"
      @click="localError = null; emit('switchMode', 'login')">已有账号？返回登录</button>
  </form>
</template>

<style scoped>
.input-actions { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); display: inline-flex; align-items: center; gap: 4px; }
.input-actions .eye-btn { position: static; transform: none; }
.input-wrap.is-pw-ok input { padding-right: 74px; border-color: rgba(74, 222, 128, 0.55); box-shadow: 0 0 0 3px rgba(74, 222, 128, 0.14); }
.pw-ok-badge { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: rgba(74, 222, 128, 0.18); border: 1px solid rgba(74, 222, 128, 0.6); color: #4ade80; box-shadow: 0 0 12px rgba(74, 222, 128, 0.28); }
.pw-rules { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pw-rule { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: var(--radius-pill); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.03); color: var(--cosmos-slate); font-size: 11px; font-weight: 500; transition: color var(--motion-fast) ease, background-color var(--motion-fast) ease, border-color var(--motion-fast) ease; }
.pw-rule.is-met { color: #4ade80; border-color: rgba(74, 222, 128, 0.45); background: rgba(74, 222, 128, 0.12); }
.rule-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: 0.6; }
</style>
