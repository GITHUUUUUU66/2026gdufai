import { afterEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import BudgetEmailSettings from './src/components/BudgetEmailSettings.vue';
import * as api from './src/api/budget-email';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

const mockSession = {
  isMock: ref(false),
  authMode: ref('cookie'),
  accountIdentity: ref('alice'),
  sessionId: ref('session-alice'),
  openLogin: vi.fn(),
};
vi.mock('./src/composables/useAuthSession', () => ({ useAuthSession: () => mockSession }));
vi.mock('./src/api/budget-email');

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('从预算设置发验证码、确认绑定、关闭提醒，切换账本后清除旧地址', async () => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  const empty = { available: true, email: null, pendingEmail: null, verificationStatus: null, enabled: false, usesServerDefault: false };
  const verified = { ...empty, email: 'alice@example.test', enabled: true };
  vi.mocked(api.getBudgetEmailSettings).mockResolvedValue(empty);
  vi.mocked(api.requestBudgetEmailCode).mockResolvedValue({ ...empty, pendingEmail: 'alice@example.test', verificationStatus: 'sent' });
  vi.mocked(api.confirmBudgetEmailCode).mockResolvedValue(verified);
  vi.mocked(api.setBudgetEmailEnabled).mockResolvedValue({ ...verified, enabled: false });

  const mounted = mountUi(BudgetEmailSettings, {});
  try {
    expect(api.getBudgetEmailSettings).not.toHaveBeenCalled();
    const details = allNodes(mounted.root).find(n => n.kind === 'details')!;
    Object.assign(details, { open: true });
    await dispatch(details, 'toggle');
    await vi.waitFor(() => expect(api.getBudgetEmailSettings).toHaveBeenCalledOnce());

    await dispatch(findNode(mounted.root, 'budget-notification-email'), 'input', 'alice@example.test');
    await dispatch(allNodes(mounted.root).find(n => n.kind === 'form')!, 'submit');
    await vi.waitFor(() => expect(visibleText(mounted.root)).toContain('验证码已发送至 alice@example.test'));
    expect(api.requestBudgetEmailCode).toHaveBeenCalledWith('alice@example.test', expect.any(AbortSignal));

    const code = findNode(mounted.root, 'budget-notification-code');
    await dispatch(code, 'input', '042123');
    await dispatch(code.parent!, 'submit');
    await vi.waitFor(() => expect(visibleText(mounted.root)).toContain('邮箱已验证并绑定'));
    expect(api.confirmBudgetEmailCode).toHaveBeenCalledWith('042123', expect.any(AbortSignal));

    const toggle = allNodes(mounted.root).find(n => n.props.role === 'switch')!;
    expect(toggle.props['aria-checked']).toBe(true);
    await dispatch(toggle, 'click');
    await vi.waitFor(() => expect(toggle.props['aria-checked']).toBe(false));
    expect(api.setBudgetEmailEnabled).toHaveBeenCalledWith(false, expect.any(AbortSignal));

    mockSession.accountIdentity.value = 'bob';
    await vi.waitFor(() => expect(api.getBudgetEmailSettings).toHaveBeenCalledTimes(2));
    expect(visibleText(mounted.root)).not.toContain('alice@example.test');
  } finally {
    mounted.unmount();
  }
});

it('仅使用服务器默认收件人的主账号关闭后仍可重新开启', async () => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null });
  const closed = {
    available: true, email: null, pendingEmail: null, verificationStatus: null,
    enabled: false, usesServerDefault: true
  };
  vi.mocked(api.getBudgetEmailSettings).mockResolvedValue(closed);
  vi.mocked(api.setBudgetEmailEnabled).mockResolvedValue({ ...closed, enabled: true });

  const mounted = mountUi(BudgetEmailSettings, {});
  try {
    const details = allNodes(mounted.root).find(n => n.kind === 'details')!;
    Object.assign(details, { open: true });
    await dispatch(details, 'toggle');
    await vi.waitFor(() => expect(api.getBudgetEmailSettings).toHaveBeenCalledOnce());

    const toggle = allNodes(mounted.root).find(n => n.props.role === 'switch')!;
    expect(toggle.props['aria-checked']).toBe(false);
    expect(visibleText(mounted.root)).toContain('可使用管理员配置的收件邮箱');
    await dispatch(toggle, 'click');
    await vi.waitFor(() => expect(api.setBudgetEmailEnabled).toHaveBeenCalledWith(true, expect.any(AbortSignal)));
    expect(visibleText(mounted.root)).toContain('邮件提醒已开启');
  } finally {
    mounted.unmount();
  }
});
