<script setup lang="ts">
import { ref, watch } from 'vue';
import { hasAccessToken } from '../../api/access-token';

const props = defineProps<{
  mode: 'token' | 'demo';
  busy: boolean;
  error: string | null;
  authRequired: boolean;
  authenticated: boolean;
  currentDisplayName: string;
  isDemoMode: boolean;
}>();

const emit = defineEmits<{
  submitToken: [token: string];
  enterWithoutToken: [];
  clearToken: [];
  submitDemo: [nickname: string];
  logout: [];
}>();

const tokenInput = ref('');
const demoNickname = ref('星际旅人');
const showToken = ref(false);

watch(() => props.isDemoMode, (active) => {
  if (active && props.currentDisplayName) demoNickname.value = props.currentDisplayName;
}, { immediate: true });

function onTokenSubmit(): void {
  const val = tokenInput.value;
  emit('submitToken', val);
  tokenInput.value = '';
}
</script>

<template>
  <form v-if="mode === 'token'" id="api-access-form" class="harness-form" @submit.prevent="onTokenSubmit">
    <p class="lead">输入部署者提供的访问令牌（<code>APP_AUTH_TOKEN</code>），以 Bearer 兼容方式验证并接入。</p>
    <div class="field">
      <div class="field-head">
        <label for="api-access-token">访问令牌</label>
        <button v-if="hasAccessToken" type="button" class="link-btn" :disabled="busy" @click="tokenInput = ''; emit('clearToken')">清除令牌</button>
      </div>
      <div class="input-wrap">
        <input id="api-access-token" :value="tokenInput" :type="showToken ? 'text' : 'password'" placeholder="输入 Bearer Access Token"
          autocomplete="off" spellcheck="false" @input="tokenInput = ($event.target as HTMLInputElement).value" />
        <button type="button" class="eye-btn" :aria-label="showToken ? '隐藏令牌' : '显示令牌'" :aria-pressed="showToken" @click="showToken = !showToken">
          <svg v-if="showToken" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-6.94" /><path d="M1 1l22 22" /><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.78 21.78 0 0 1-2.16 3.19" /></svg>
          <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
        </button>
      </div>
    </div>
    <p v-if="error" class="alert-err" role="alert">{{ error }}</p>
    <p v-else-if="hasAccessToken" class="status-note" role="status">当前内存已持有访问令牌，可直接提交校验或更换新令牌。</p>
    <button type="submit" class="primary-btn" :disabled="busy">{{ busy ? '验证中…' : '验证并进入' }}</button>
    <template v-if="!authRequired">
      <div class="divider" aria-hidden="true"><span>或</span></div>
      <button type="button" class="secondary-btn" :disabled="busy" @click="emit('enterWithoutToken')">未配置鉴权？免密直连进入</button>
    </template>
  </form>
  <form v-else class="harness-form" @submit.prevent="emit('submitDemo', demoNickname)">
    <p class="lead">以本地演示身份体验多轮对话、智能记账与统计，不上传个人信息。</p>
    <div class="field">
      <label for="harness-demo-nick">展示昵称</label>
      <input id="harness-demo-nick" :value="demoNickname" maxlength="20" placeholder="例如：星际旅人"
        @input="demoNickname = ($event.target as HTMLInputElement).value" />
    </div>
    <p v-if="error" class="alert-err" role="alert">{{ error }}</p>
    <button type="submit" class="primary-btn">进入演示工作台</button>
    <button v-if="authenticated" type="button" class="secondary-btn" @click="emit('logout')">退出登录</button>
  </form>
</template>
