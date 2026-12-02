<script setup lang="ts">
import { inject, ref, watch } from 'vue';
import { hasAccessToken, setAccessToken } from '../api/access-token';
import { captureContextKey, useCaptureFlow } from '../composables/useCaptureFlow';

const open = defineModel<boolean>('open', { default: false });
const input = ref('');
const error = ref<string | null>(null);

// 仅在存在可信会话提供者时订阅记账流状态，避免独立挂载时覆盖 contextProvider。
const existingProvider = inject(captureContextKey, null);
const captureSnapshot = existingProvider ? useCaptureFlow().snapshot : null;
watch(
  () => captureSnapshot?.value.error,
  (err) => {
    if (typeof err === 'string' && err.startsWith('UNAUTHORIZED:')) {
      open.value = true;
    }
  },
);

function onToggle(event: Event): void {
  const target = event.target as { open?: unknown } | null;
  if (target && typeof target.open === 'boolean') {
    open.value = target.open;
  }
}

function save(): void {
  try {
    setAccessToken(input.value);
    input.value = '';
    error.value = null;
  } catch (value: unknown) {
    error.value = value instanceof Error ? value.message : '请核对访问令牌。';
  }
}

function clear(): void {
  setAccessToken('');
  input.value = '';
  error.value = null;
}
</script>

<template>
  <details class="access-panel" :open="open" @toggle="onToggle">
    <summary>记账服务访问设置 · {{ hasAccessToken ? '本次令牌已设置' : '本次未设置令牌' }}</summary>
    <p>服务已设置访问令牌时，请输入部署者提供的令牌。仅保存在当前页面内存，刷新后需重新输入。</p>
    <form id="api-access-form" @submit.prevent="save">
      <label for="api-access-token">访问令牌</label>
      <input
        id="api-access-token"
        type="password"
        :value="input"
        autocomplete="off"
        spellcheck="false"
        @input="input = ($event.target as HTMLInputElement).value"
      />
      <button type="submit">保存本次访问令牌</button>
      <button type="button" :disabled="!hasAccessToken" @click="clear">清除令牌</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else role="status">
      {{ hasAccessToken ? '后续请求将携带本次令牌，可继续提交或重试原请求。' : '未设置鉴权的开发服务可直接使用。' }}
    </p>
  </details>
</template>

<style scoped>
.access-panel {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  background: var(--color-surface);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md);
}

summary {
  cursor: pointer;
  min-height: var(--size-touch);
  display: flex;
  align-items: center;
  font-size: var(--text-sm);
  font-weight: 600;
}

p,
label {
  font-size: var(--text-sm);
}

form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

input {
  min-width: 0;
  flex: 1 1 12rem;
  min-height: var(--size-touch);
  font-family: inherit;
  font-size: var(--text-base);
  padding: var(--space-2);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-sm);
}

button {
  min-height: var(--size-touch);
  font: inherit;
  font-size: var(--text-sm);
  padding: var(--space-2) var(--space-3);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  cursor: pointer;
}
</style>
