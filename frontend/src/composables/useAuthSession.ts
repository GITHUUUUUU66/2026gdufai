import { computed, ref } from 'vue';
import { getAuthStatus, listAuthSessions, loginWithPasswordApi, logoutSessionApi, registerAccountApi, revokeAuthSession, revokeOtherAuthSessions, type AuthLoginResponse, type AuthSessionItem, type AuthStatusResponse, type AuthUser } from '../api/auth';
import { getAccessToken, hasAccessToken, setAccessToken } from '../api/access-token';
import { getCategories } from '../api/index';
import { getDemoUserId, isMockEnabled } from '../api/request';

export type AuthTab = 'login' | 'register' | 'token' | 'sessions' | 'demo';
export type AuthMode = 'guest' | 'cookie' | 'token' | 'open' | 'demo';

const initialGate = () => typeof window !== 'undefined' && !isMockEnabled();

const modalOpen = ref(false);
const activeTab = ref<AuthTab>(isMockEnabled() ? 'demo' : initialGate() ? 'login' : 'token');
const authenticated = ref(false);
const authMode = ref<AuthMode>('guest');
const authRequired = ref(initialGate());
const allowRegister = ref(true);
const bearerEnabled = ref(true);
const ready = ref(!initialGate());
const user = ref<AuthUser | null>(null);
const sessionId = ref<string | null>(null);
const sessions = ref<AuthSessionItem[]>([]);
const displayName = ref(isMockEnabled() ? '演示访客' : '未登录');
const statusHint = ref('');
let inflightBootstrap: Promise<void> | null = null; let authSeq = 0;

function applyCookieSession(res: AuthLoginResponse): void {
  setAccessToken(''); authSeq += 1;
  authenticated.value = true; authRequired.value = true; ready.value = true;
  authMode.value = 'cookie'; user.value = res.user; sessionId.value = res.sessionId;
  displayName.value = res.user.nickname || res.user.username;
  statusHint.value = ''; modalOpen.value = false;
}

function applyStatusResponse(res: AuthStatusResponse): void {
  authRequired.value = res.authRequired;
  allowRegister.value = res.allowRegister;
  bearerEnabled.value = res.bearerEnabled;
  if (res.authenticated && res.user) {
    authenticated.value = true; user.value = res.user; sessionId.value = res.sessionId;
    authMode.value = res.method === 'bearer' ? 'token' : res.method === 'open' ? 'open' : 'cookie';
    displayName.value = res.user.nickname || res.user.username;
    if (res.method === 'cookie') modalOpen.value = false;
    return;
  }
  authenticated.value = false; authMode.value = 'guest'; user.value = null; sessionId.value = null;
  displayName.value = '未登录';
  if (res.authRequired) {
    activeTab.value = res.hasAccounts || !res.allowRegister ? 'login' : 'register';
    modalOpen.value = true;
  }
}

/** 重置认证会话态（供单元测试隔离调用）。 */
export function resetAuthSessionForTest(): void {
  setAccessToken(''); authSeq += 1; inflightBootstrap = null;
  const gate = initialGate();
  modalOpen.value = false;
  activeTab.value = isMockEnabled() ? 'demo' : gate ? 'login' : 'token';
  authenticated.value = false; authMode.value = 'guest'; authRequired.value = gate;
  allowRegister.value = true; bearerEnabled.value = true; ready.value = !gate;
  user.value = null; sessionId.value = null; sessions.value = [];
  displayName.value = isMockEnabled() ? '演示访客' : '未验证会话';
  statusHint.value = '';
}

/** DSH 风格全站鉴权会话管理：Cookie 持久化会话 + 多用户隔离 + 兼容 Bearer Token。 */
export function useAuthSession() {
  const isMock = computed(() => isMockEnabled());
  const currentUserId = computed(() => user.value?.id ?? getDemoUserId());
  /** 账号切换标识：同一 userId 在不同认证方式/登录态之间切换时也必须变化。 */
  const accountIdentity = computed(
    () => `${authenticated.value ? 'auth' : 'anon'}:${authMode.value}:${currentUserId.value}`,
  );
  const gateLocked = computed(() => !isMock.value && (!ready.value || (authRequired.value && !authenticated.value)));
  const avatarInitial = computed(() => [...displayName.value.trim()][0] ?? '喵');
  const modeLabel = computed(() => {
    if (authMode.value === 'cookie' && user.value) return `${user.value.role === 'admin' ? '管理员' : '已登录'} · @${user.value.username}`;
    if (authMode.value === 'token') return hasAccessToken.value ? '服务令牌已验证' : '免密直连会话';
    if (authMode.value === 'open') return '开发免密模式';
    if (authMode.value === 'demo') return '本地演示账号';
    return isMock.value ? '本地演示模式' : '未登录';
  });

  function openLogin(tab?: AuthTab, hint = ''): void {
    activeTab.value = tab ?? (isMock.value ? 'demo' : authMode.value === 'cookie' && authenticated.value ? 'sessions' : authRequired.value ? 'login' : 'token');
    statusHint.value = hint; modalOpen.value = true;
    if (activeTab.value === 'sessions' && authMode.value === 'cookie') void loadSessions();
  }

  function closeLogin(): void { if (!gateLocked.value) { modalOpen.value = false; statusHint.value = ''; } }

  function markSessionExpired(hint = '登录会话已失效，请重新登录。'): void {
    authSeq += 1; authenticated.value = false; authMode.value = 'guest'; user.value = null; sessionId.value = null;
    sessions.value = []; displayName.value = '未登录';
    openLogin(authRequired.value ? 'login' : 'token', hint);
  }

  async function bootstrap(): Promise<void> {
    if (isMock.value) { ready.value = true; authRequired.value = false; return; }
    if (inflightBootstrap) return inflightBootstrap;
    const seq = authSeq;
    const req = getAuthStatus().then((res) => { if (seq === authSeq) applyStatusResponse(res); })
      .catch((err: unknown) => { if (seq !== authSeq) return; statusHint.value = err instanceof Error ? err.message : '无法连接认证服务，请稍后重试。'; if (authRequired.value) modalOpen.value = true; })
      .finally(() => { if (seq === authSeq) ready.value = true; if (inflightBootstrap === req) inflightBootstrap = null; });
    inflightBootstrap = req;
    return req;
  }

  async function loginWithPassword(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
    try { applyCookieSession(await loginWithPasswordApi(username.trim(), password)); return { ok: true }; }
    catch (err: unknown) { return { ok: false, error: err instanceof Error ? err.message : '登录失败，请核对账号与密码。' }; }
  }

  async function register(username: string, password: string, nickname?: string): Promise<{ ok: boolean; error?: string }> {
    try { applyCookieSession(await registerAccountApi(username.trim(), password, nickname)); return { ok: true }; }
    catch (err: unknown) { return { ok: false, error: err instanceof Error ? err.message : '注册失败，请检查输入。' }; }
  }

  async function loginWithToken(rawToken: string): Promise<{ ok: boolean; error?: string }> {
    const trimmed = rawToken.trim();
    if (!trimmed) return { ok: false, error: '请输入部署者提供的访问令牌，或使用免密直连。' };
    authSeq += 1;
    try {
      // Cookie 会话优先于 Bearer；切换令牌前必须先注销，否则错误令牌会被旧 Cookie 放行。
      if (!isMock.value && authMode.value === 'cookie') await logoutSessionApi().catch(() => {});
      setAccessToken(trimmed);
      if (!isMock.value) await getCategories();
      authenticated.value = true; authMode.value = 'token'; ready.value = true;
      user.value = null; sessionId.value = null; sessions.value = []; displayName.value = '服务令牌会话';
      statusHint.value = ''; modalOpen.value = false;
      return { ok: true };
    } catch (err: unknown) {
      setAccessToken(''); authenticated.value = false; authMode.value = 'guest'; user.value = null; sessionId.value = null; sessions.value = []; displayName.value = '未登录';
      return { ok: false, error: err instanceof Error ? err.message : '访问令牌校验失败，请核对。' };
    }
  }

  async function connectWithoutToken(): Promise<{ ok: boolean; error?: string }> {
    authSeq += 1;
    try {
      if (!isMock.value && authMode.value === 'cookie') await logoutSessionApi().catch(() => {});
      setAccessToken('');
      if (!isMock.value) await getCategories();
      authenticated.value = true; authMode.value = 'token'; ready.value = true;
      user.value = null; sessionId.value = null; sessions.value = []; displayName.value = isMock.value ? '演示直连' : '免密直连会话';
      statusHint.value = ''; modalOpen.value = false;
      return { ok: true };
    } catch (err: unknown) {
      if (!isMock.value) { authenticated.value = false; authMode.value = 'guest'; user.value = null; sessionId.value = null; sessions.value = []; displayName.value = '未登录'; }
      return { ok: false, error: err instanceof Error ? err.message : '当前服务启用了访问鉴权，请先登录。' };
    }
  }

  function loginAsDemo(nickname: string): { ok: boolean; error?: string } {
    const clean = [...nickname.trim()].slice(0, 20).join('');
    if (!clean) return { ok: false, error: '请输入演示账号昵称。' };
    authenticated.value = true; authMode.value = 'demo'; displayName.value = clean;
    statusHint.value = ''; modalOpen.value = false;
    return { ok: true };
  }

  async function loadSessions(): Promise<void> {
    if (isMock.value || authMode.value !== 'cookie') return;
    const seq = authSeq;
    const list = await listAuthSessions();
    if (seq === authSeq && authMode.value === 'cookie') sessions.value = list;
  }

  async function revokeSession(id: string): Promise<void> {
    await revokeAuthSession(id);
    if (id === sessionId.value) { await logout(); return; }
    sessions.value = sessions.value.filter(s => s.id !== id);
  }

  async function revokeOtherSessions(): Promise<number> {
    const { revoked } = await revokeOtherAuthSessions();
    await loadSessions();
    return revoked;
  }

  async function logout(): Promise<void> {
    authSeq += 1; const wasCookie = authMode.value === 'cookie';
    setAccessToken('');
    if (!isMock.value && wasCookie) await logoutSessionApi().catch(() => {});
    authenticated.value = false; authMode.value = 'guest'; user.value = null; sessionId.value = null; sessions.value = [];
    displayName.value = isMock.value ? '演示访客' : '未验证会话';
    openLogin(isMock.value ? 'demo' : authRequired.value ? 'login' : 'token', '已退出当前登录会话。');
  }

  return {
    modalOpen, activeTab, authenticated, authMode, authRequired, allowRegister, bearerEnabled,
    ready, user, sessionId, sessions, displayName, statusHint, isMock, hasAccessToken,
    currentUserId, accountIdentity, gateLocked, avatarInitial, modeLabel, getToken: getAccessToken,
    bootstrap, openLogin, closeLogin, markSessionExpired, loginWithPassword, register,
    loginWithToken, connectWithoutToken, loginAsDemo, loadSessions, revokeSession, revokeOtherSessions, logout,
  };
}
