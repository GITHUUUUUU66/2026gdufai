import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createMemoryHistory } from 'vue-router';
import type { ImportBatch } from '@gduf/capture-flow';
import { appRoutes, createAppRouter } from './src/router/index';
import { allNodes, dispatch, findNode, mountApp, mountCaptureApp, stubCaptureFetch, visibleOpenText, visibleText } from './test-support/app-renderer';
import { setAccessToken } from './src/api/access-token';

afterEach(() => {
  setAccessToken('');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('6 条真实路由全部可解析，且全站导航仅存在唯一 aria-current="page"', async () => {
  const router = createAppRouter(createMemoryHistory());
  const paths = ['/', '/capture', '/transactions', '/stats', '/budget', '/assistant'];
  for (const path of paths) {
    expect(router.resolve(path).matched.length).toBeGreaterThan(0);
  }
  expect(appRoutes.map(r => r.path)).toEqual(paths);

  const mounted = await mountApp('/');
  try {
    expect(visibleText(mounted.root)).toContain('其喵理财助手');
    for (const path of paths) {
      await mounted.router.push(path);
      await nextTick();
      const activeLinks = allNodes(mounted.root).filter(node => node.props['aria-current'] === 'page');
      expect(activeLinks).toHaveLength(1);
      expect(activeLinks[0]!.props.href ?? activeLinks[0]!.props.to).toBe(path);
    }
  } finally {
    mounted.unmount();
  }
});

it('ApiAccessPanel 在首页不挂载，其余页默认折叠且 401 时自动展开且不清空 contextProvider', async () => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
  vi.stubGlobal('document', { activeElement: null });
  const app = await mountApp('/');
  try {
    expect(allNodes(app.root).some(node => node.props.id === 'api-access-form')).toBe(false);
  } finally {
    app.unmount();
  }

  const client = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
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
    const details = allNodes(cap.root).find(node => node.kind === 'details' && allNodes(node).some(c => c.props.id === 'api-access-form'))!;
    expect(details.props.open).toBe(false);
    expect(visibleOpenText(details)).not.toContain('请核对访问令牌');

    cap.view.value!.acceptDrafts([{
      rawText: '午饭 18 元', amount: 18, merchant: null, direction: 'expense',
      occurredAt: '2026-11-17T12:00:00+08:00', modality: 'text', sourceRef: null, confidence: null,
    }]);
    await nextTick();
    const submitBtn = allNodes(cap.root).find(node => node.kind === 'button' && visibleText(node).includes('确认并提交'))!;
    expect(submitBtn.props.disabled).toBe(false);
    await dispatch(submitBtn, 'click');
    expect(details.props.open).toBe(true);

    await cap.router.push('/stats');
    await cap.router.push('/capture');
    await nextTick();
    expect(cap.view.value).not.toBeNull();
  } finally {
    cap.unmount();
  }
});
