import { afterEach, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { getAccessToken, setAccessToken } from './src/api/access-token';
import { resetAuthSessionForTest, useAuthSession } from './src/composables/useAuthSession';
import { useChatAutoScroll } from './src/composables/useChatAutoScroll';
import { allNodes, dispatch, findNode, mountApp, visibleText } from './test-support/app-renderer';

afterEach(() => {
  resetAuthSessionForTest();
  setAccessToken('');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('DeepSeek Harness 支持 /?auth=login 唤起、Token 校验（200 放行 / 401 退回）及演示账号切换', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('document', { activeElement: null });
  const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth === 'Bearer good-token') return Response.json([]);
    return Response.json({ error: { code: 'UNAUTHORIZED', message: '无效令牌' } }, { status: 401 });
  });
  vi.stubGlobal('fetch', fetcher);

  const mounted = await mountApp('/?auth=login');
  try {
    const form = findNode(mounted.root, 'api-access-form');
    const tokenInput = findNode(mounted.root, 'api-access-token');

    await dispatch(tokenInput, 'input', 'bad-token');
    await dispatch(form, 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(getAccessToken()).toBe('');
    expect(visibleText(mounted.root)).toContain('无效令牌');

    await dispatch(tokenInput, 'input', 'good-token');
    await dispatch(form, 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(getAccessToken()).toBe('good-token');
    expect(useAuthSession().authenticated.value).toBe(true);

    // 切换本地演示账号与退出登录
    const auth = useAuthSession();
    const sameUserId = auth.currentUserId.value;
    const identityBeforeDemo = auth.accountIdentity.value;
    auth.openLogin('demo');
    await nextTick();
    const nickInput = findNode(mounted.root, 'harness-demo-nick');
    await dispatch(nickInput, 'input', '星空测试员');
    const demoForm = allNodes(mounted.root).find(n => n.kind === 'form' && allNodes(n).some(c => c.props.id === 'harness-demo-nick'))!;
    await dispatch(demoForm, 'submit');
    expect(auth.displayName.value).toBe('星空测试员');
    expect(auth.currentUserId.value).toBe(sameUserId);
    expect(auth.accountIdentity.value).not.toBe(identityBeforeDemo);

    auth.logout();
    expect(getAccessToken()).toBe('');
    expect(auth.authenticated.value).toBe(false);
    expect(auth.modalOpen.value).toBe(true);
  } finally {
    mounted.unmount();
  }
});

it('Cookie 会话下切换令牌必须先注销，错误令牌不能被旧 Cookie 放行', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  const calls: string[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    calls.push(target);
    if (target.includes('/api/auth/login')) {
      return Response.json({
        user: { id: 'u_cookie', username: 'cookie-user', nickname: 'Cookie 用户', role: 'user' },
        sessionId: 'sess-1',
        method: 'cookie',
      });
    }
    if (target.includes('/api/auth/logout')) return Response.json({ ok: true });
    if (target.includes('/api/categories')) {
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth === 'Bearer bad-token') {
        return Response.json({ error: { code: 'UNAUTHORIZED', message: '无效令牌' } }, { status: 401 });
      }
      return Response.json([]);
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetcher);

  const auth = useAuthSession();
  const login = await auth.loginWithPassword('cookie-user', 'password123');
  expect(login.ok).toBe(true);
  expect(auth.authMode.value).toBe('cookie');

  const switched = await auth.loginWithToken('bad-token');
  expect(switched.ok).toBe(false);
  expect(calls.some(url => url.includes('/api/auth/logout'))).toBe(true);
  expect(getAccessToken()).toBe('');
});

it('AI 对话：Mock 模式输入“中午吃饭花了 20 块”生成内联可编辑草稿，附件上传可触发识别', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'true');
  const mounted = await mountApp('/');
  try {
    const input = findNode(mounted.root, 'home-assistant-input');
    const form = allNodes(mounted.root).find(n => n.kind === 'form' && allNodes(n).some(c => c.props.id === 'home-assistant-input'))!;
    await dispatch(input, 'input', '中午吃饭花了 20 块');
    await dispatch(form, 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();

    const text = visibleText(mounted.root);
    expect(text).toContain('已为你解析出 1 条待确认草稿');
    expect(text).toContain('确认入库');
    expect(text).toContain('前往智能记账核对并提交');

    const fileInput = allNodes(mounted.root).find(n => n.kind === 'input' && n.props.type === 'file')!;
    const receiptFile = new File(['mock'], 'lunch.png', { type: 'image/png' });
    Object.assign(fileInput, { files: [receiptFile] });
    await dispatch(fileInput, 'change');
    expect(visibleText(mounted.root)).toContain('lunch.png');
    await dispatch(form, 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(visibleText(mounted.root)).toContain('lunch.png');
  } finally {
    mounted.unmount();
  }
});

it('useChatAutoScroll 支持自动滚底、悬浮窗收起保持浏览位置，且有新消息时直达底部', async () => {
  const el = { scrollTop: 0, scrollHeight: 1000, clientHeight: 300 } as unknown as HTMLElement;
  const elRef = ref<HTMLElement | null>(el);
  const scroller = useChatAutoScroll(elRef);

  await scroller.scrollToBottom(true);
  expect(el.scrollTop).toBe(1000);

  // 用户上翻历史（非底部）后收起
  el.scrollTop = 240;
  scroller.onScroll();
  expect(scroller.isAtBottom.value).toBe(false);
  expect(scroller.showScrollBottom.value).toBe(true);
  scroller.captureScrollState();

  // 无新消息展开：恢复到 240
  el.scrollTop = 0;
  await scroller.restoreScrollState(false);
  expect(el.scrollTop).toBe(240);

  // 有新消息展开：直达底部
  await scroller.restoreScrollState(true);
  expect(el.scrollTop).toBe(1000);
});

it('全站强门禁模式：未登录锁在星空门禁，注册/刷新恢复/设备会话踢出与登出全流程闭环', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  const winListeners: Record<string, Array<(ev: unknown) => void>> = {};
  vi.stubGlobal('window', {
    addEventListener: vi.fn((type: string, cb: (ev: unknown) => void) => { (winListeners[type] ??= []).push(cb); }),
    removeEventListener: vi.fn(),
    matchMedia: vi.fn(() => ({ matches: false })),
  });
  vi.stubGlobal('document', { activeElement: null });
  resetAuthSessionForTest();

  let currentUser: { id: string; username: string; nickname: string; role: 'admin' | 'user' } | null = null;
  let activeSessions = [
    { id: 'sess_now', userAgent: 'Chrome/120', ipAddress: '127.0.0.1', createdAt: '2026-12-04T18:00:00+08:00', lastSeenAt: '2026-12-04T18:05:00+08:00', expiresAt: '2026-12-11T18:00:00+08:00', isCurrent: true },
    { id: 'sess_other', userAgent: 'Edg/120', ipAddress: '10.0.0.2', createdAt: '2026-12-04T17:00:00+08:00', lastSeenAt: '2026-12-04T17:30:00+08:00', expiresAt: '2026-12-11T17:00:00+08:00', isCurrent: false },
  ];

  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url);
    if (path.endsWith('/api/auth/status')) {
      return Response.json({
        authRequired: true,
        allowRegister: true,
        hasAccounts: currentUser !== null,
        bearerEnabled: true,
        authenticated: currentUser !== null,
        method: currentUser ? 'cookie' : null,
        user: currentUser,
        sessionId: currentUser ? 'sess_now' : null,
      });
    }
    if (path.endsWith('/api/auth/register')) {
      const body = JSON.parse(String(init?.body)) as { username: string; nickname?: string };
      currentUser = { id: 'u_cookie_01', username: body.username, nickname: body.nickname || body.username, role: 'admin' };
      return Response.json({ user: currentUser, sessionId: 'sess_now', method: 'cookie' }, { status: 201 });
    }
    if (path.endsWith('/api/auth/sessions') && (!init?.method || init.method === 'GET')) {
      return Response.json(activeSessions);
    }
    if (path.includes('/api/auth/sessions/sess_other') && init?.method === 'DELETE') {
      activeSessions = activeSessions.filter(s => s.id !== 'sess_other');
      return new Response(null, { status: 204 });
    }
    if (path.endsWith('/api/auth/logout')) {
      currentUser = null;
      return Response.json({ ok: true });
    }
    if (path.endsWith('/api/categories')) return Response.json([]);
    return Response.json({});
  });
  vi.stubGlobal('fetch', fetcher);

  const mounted = await mountApp('/');
  try {
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    const auth = useAuthSession();
    expect(auth.gateLocked.value).toBe(true);
    expect(allNodes(mounted.root).some(n => n.props.id === 'home-assistant-input')).toBe(false);
    expect(allNodes(mounted.root).some(n => n.props['aria-label'] === '关闭登录界面')).toBe(false);
    for (const cb of winListeners.keydown ?? []) cb({ key: 'Escape' });
    await nextTick();
    expect(auth.gateLocked.value).toBe(true);

    await dispatch(findNode(mounted.root, 'auth-username'), 'input', 'star_user');
    await dispatch(findNode(mounted.root, 'auth-nickname'), 'input', '星图管理员');
    // 先输入部分满足要求的密码（含字母、数字、无空格，但不足 8 位）：仅对应项高亮，无尾部绿色对勾
    await dispatch(findNode(mounted.root, 'auth-password'), 'input', 'abc123');
    await nextTick();
    const rulesPartial = allNodes(mounted.root).filter(n => typeof n.props.class === 'string' && n.props.class.includes('pw-rule'));
    expect(rulesPartial.filter(n => String(n.props.class).includes('is-met'))).toHaveLength(3);
    expect(allNodes(mounted.root).some(n => n.props.id === 'auth-password-ok')).toBe(false);

    // 补全至全部要求满足：4 项全绿且密码行尾部显示绿色对勾
    await dispatch(findNode(mounted.root, 'auth-password'), 'input', 'strongpass123');
    await nextTick();
    const rulesFull = allNodes(mounted.root).filter(n => typeof n.props.class === 'string' && n.props.class.includes('pw-rule'));
    expect(rulesFull.filter(n => String(n.props.class).includes('is-met'))).toHaveLength(4);
    expect(findNode(mounted.root, 'auth-password-ok')).toBeDefined();

    await dispatch(findNode(mounted.root, 'auth-password-confirm'), 'input', 'strongpass123');
    await dispatch(findNode(mounted.root, 'auth-register-form'), 'submit');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();

    expect(auth.gateLocked.value).toBe(false);
    expect(auth.currentUserId.value).toBe('u_cookie_01');
    expect(findNode(mounted.root, 'home-assistant-input')).toBeDefined();
    expect(visibleText(mounted.root)).toContain('星图管理员');

    auth.openLogin('sessions');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(visibleText(mounted.root)).toContain('Microsoft Edge');
    const kickBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).trim() === '踢出')!;
    await dispatch(kickBtn, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(auth.sessions.value).toHaveLength(1);

    const logoutBtn = allNodes(mounted.root).find(n => n.kind === 'button' && visibleText(n).includes('退出当前账号'))!;
    await dispatch(logoutBtn, 'click');
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(auth.gateLocked.value).toBe(true);
    expect(allNodes(mounted.root).some(n => n.props.id === 'home-assistant-input')).toBe(false);
  } finally {
    mounted.unmount();
  }

  currentUser = { id: 'u_cookie_01', username: 'star_user', nickname: '星图管理员', role: 'admin' };
  resetAuthSessionForTest();
  const reloaded = await mountApp('/');
  try {
    await new Promise(r => setTimeout(r, 0));
    await nextTick();
    expect(useAuthSession().gateLocked.value).toBe(false);
    expect(findNode(reloaded.root, 'home-assistant-input')).toBeDefined();
  } finally {
    reloaded.unmount();
  }
});
