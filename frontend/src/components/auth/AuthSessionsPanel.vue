<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useAuthSession } from '../../composables/useAuthSession';

const auth = useAuthSession();
const busy = ref(false);
const message = ref<string | null>(null);
const error = ref<string | null>(null);

function shortAgent(ua: string): string {
  const clean = ua.trim();
  if (!clean) return '未知客户端';
  if (/Edg\//i.test(clean)) return 'Microsoft Edge';
  if (/Chrome\//i.test(clean)) return 'Chrome 浏览器';
  if (/Firefox\//i.test(clean)) return 'Firefox 浏览器';
  if (/Safari\//i.test(clean)) return 'Safari 浏览器';
  return clean.slice(0, 28);
}

function shortTime(iso: string): string {
  return iso.replace('T', ' ').slice(0, 16);
}

async function refresh(): Promise<void> {
  if (busy.value) return;
  busy.value = true; error.value = null; message.value = null;
  try { await auth.loadSessions(); }
  catch (err: unknown) { error.value = err instanceof Error ? err.message : '刷新会话列表失败。'; }
  finally { busy.value = false; }
}

async function kickOne(id: string): Promise<void> {
  if (busy.value) return;
  busy.value = true; error.value = null; message.value = null;
  try { await auth.revokeSession(id); message.value = '已吊销该设备会话。'; }
  catch (err: unknown) { error.value = err instanceof Error ? err.message : '操作失败。'; }
  finally { busy.value = false; }
}

async function kickOthers(): Promise<void> {
  if (busy.value) return;
  busy.value = true; error.value = null; message.value = null;
  try {
    const count = await auth.revokeOtherSessions();
    message.value = count > 0 ? `已踢出 ${count} 台其他设备。` : '当前没有其他活跃设备。';
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '操作失败。';
  } finally { busy.value = false; }
}

onMounted(() => { void auth.loadSessions().catch(() => {}); });
</script>

<template>
  <div class="harness-form">
    <div class="user-card">
      <div>
        <strong class="user-title">{{ auth.user.value?.nickname || auth.displayName.value }}</strong>
        <p class="user-sub">@{{ auth.user.value?.username }} · {{ auth.user.value?.role === 'admin' ? '管理员' : '普通成员' }}</p>
      </div>
      <button type="button" class="link-btn" :disabled="busy" @click="refresh">刷新设备</button>
    </div>

    <ul v-if="auth.sessions.value.length > 0" class="session-list" aria-label="活跃设备会话">
      <li v-for="item in auth.sessions.value" :key="item.id" class="session-row">
        <div class="session-meta">
          <div class="session-head">
            <span class="session-ua">{{ shortAgent(item.userAgent) }}</span>
            <span v-if="item.isCurrent" class="badge-now">当前设备</span>
          </div>
          <small class="session-sub">{{ item.ipAddress || '未知 IP' }} · 最近活跃 {{ shortTime(item.lastSeenAt) }}</small>
        </div>
        <button type="button" class="kick-btn" :disabled="busy" @click="kickOne(item.id)">
          {{ item.isCurrent ? '下线' : '踢出' }}
        </button>
      </li>
    </ul>
    <p v-else class="lead">暂无活跃会话记录，点击「刷新设备」同步最新状态。</p>

    <p v-if="error" class="alert-err" role="alert">{{ error }}</p>
    <p v-else-if="message" class="status-note" role="status">{{ message }}</p>

    <div class="session-actions">
      <button type="button" class="secondary-btn" :disabled="busy || auth.sessions.value.length <= 1" @click="kickOthers">
        踢出其他全部设备
      </button>
      <button type="button" class="primary-btn" :disabled="busy" @click="auth.logout()">退出当前账号</button>
    </div>
  </div>
</template>

<style scoped>
.user-card { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: var(--radius-lg); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.04); }
.user-title { font-size: var(--text-sm); color: var(--cosmos-lunar); }
.user-sub { margin: 2px 0 0; font-size: var(--text-xs); color: var(--cosmos-slate); }
.session-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 11.5rem; overflow-y: auto; }
.session-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: var(--radius-md); border: var(--border-width) solid var(--color-border); background: rgba(255, 255, 255, 0.025); }
.session-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.session-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.session-ua { font-size: var(--text-xs); font-weight: 600; color: var(--cosmos-lunar); }
.badge-now { padding: 1px 6px; border-radius: var(--radius-pill); background: rgba(165, 180, 252, 0.22); color: var(--cosmos-ice); font-size: 11px; }
.session-sub { font-size: 11px; color: var(--cosmos-slate); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kick-btn { flex-shrink: 0; min-height: 30px; padding: 4px 10px; border-radius: var(--radius-md); border: var(--border-width) solid rgba(243, 163, 163, 0.28); background: rgba(243, 163, 163, 0.08); color: var(--color-danger); font: inherit; font-size: 11px; cursor: pointer; }
.kick-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.session-actions { display: flex; flex-direction: column; gap: 8px; }
</style>
