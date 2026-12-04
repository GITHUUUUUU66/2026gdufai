import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createMemoryHistory } from 'vue-router';
import type { ImportBatch } from '@gduf/capture-flow';
import { appRoutes, createAppRouter } from './src/router/index';
import { allNodes, dispatch, findNode, mountApp, mountCaptureApp, stubCaptureFetch, visibleText } from './test-support/app-renderer';
import { setAccessToken } from './src/api/access-token';
import { resetAuthSessionForTest } from './src/composables/useAuthSession';

afterEach(() => {
  resetAuthSessionForTest();
  setAccessToken('');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('5 条主路由全部可解析、/assistant 重定向回首页，且全站导航仅存在唯一 aria-current="page"', async () => {
  const router = createAppRouter(createMemoryHistory());
  const paths = ['/', '/capture', '/transactions', '/stats', '/budget'];
  for (const path of paths) {
    expect(router.resolve(path).matched.length).toBeGreaterThan(0);
  }
  expect(appRoutes.map(r => r.path)).toEqual([...paths, '/assistant']);

  const mounted = await mountApp('/');
  try {
    expect(visibleText(mounted.root)).toContain('其喵理财助手');
    for (const path of paths) {
      await mounted.router.push(path);
      await nextTick();
      const activeLinks = allNodes(mounted.root).filter(node => node.props['aria-current'] === 'page');
      expect(activeLinks).toHaveLength(1);
      expect(activeLinks[0]!.props.href ?? activeLinks[0]!.props.to).toBe(path);
      if (path !== '/') {
        const sideNav = allNodes(mounted.root).find(node => node.kind === 'aside' && node.props.class?.toString().includes('side-nav-bar'));
        expect(sideNav).toBeDefined();
        expect(visibleText(sideNav!)).not.toContain('问问其喵');
      }
    }
    await mounted.router.push('/assistant');
    await nextTick();
    expect(mounted.router.currentRoute.value.path).toBe('/');
  } finally {
    mounted.unmount();
  }
});

it('DeepSeek Harness 认证层在首页默认不挂载，其余 API 页遇 401 自动唤起且不清空 contextProvider', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('document', { activeElement: null });
  const app = await mountApp('/');
  try {
    expect(allNodes(app.root).some(node => node.props.id === 'api-access-form')).toBe(false);
  } finally {
    app.unmount();
  }

  const client = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/api/categories')) return Response.json([]);
    if (new Headers(init?.headers).get('Authorization') !== 'Bearer valid') {
      return Response.json({ error: { code: 'UNAUTHORIZED', message: '请核对令牌' } }, { status: 401 });
    }
    const batch = JSON.parse(String(init?.body)) as ImportBatch;
    return Response.json({ batchId: batch.batchId, results: [] });
  });
  stubCaptureFetch(client);
  const cap = await mountCaptureApp();
  try {
    expect(cap.view.value).not.toBeNull();
    const tokenInput = findNode(cap.root, 'api-access-token');
    expect(tokenInput).toBeDefined();
    const backdrop = allNodes(cap.root).find(node => typeof node.props.class === 'string' && node.props.class.includes('harness-backdrop'))!;
    expect(backdrop.props.hidden).toBe(true);

    cap.view.value!.acceptDrafts([{
      rawText: '午饭 18 元', amount: 18, merchant: null, direction: 'expense',
      occurredAt: '2026-11-17T12:00:00+08:00', modality: 'text', sourceRef: null, confidence: null,
    }]);
    await nextTick();
    const submitBtn = allNodes(cap.root).find(node => node.kind === 'button' && visibleText(node).includes('确认并提交'))!;
    expect(submitBtn.props.disabled).toBe(false);
    await dispatch(submitBtn, 'click');
    expect(backdrop.props.hidden).toBe(false);

    await cap.router.push('/stats');
    await cap.router.push('/capture');
    await nextTick();
    expect(cap.view.value).not.toBeNull();
  } finally {
    cap.unmount();
  }
});
