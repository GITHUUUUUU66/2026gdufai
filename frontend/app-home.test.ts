import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { allNodes, dispatch, mountApp, visibleText } from './test-support/app-renderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('首页展示品牌、简介、唯一主 CTA、4 格时钟真链接并零请求渲染', async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);

  const mounted = await mountApp('/');
  try {
    const text = visibleText(mounted.root);
    expect(text).toContain('其喵理财助手');
    expect(text).toContain('一句话、一张小票，记清每一笔。');
    expect(fetchSpy).not.toHaveBeenCalled();

    const primaryCtas = allNodes(mounted.root).filter(
      node => typeof node.props.class === 'string' && node.props.class.split(/\s+/).includes('btn-primary'),
    );
    expect(primaryCtas).toHaveLength(1);
    expect(visibleText(primaryCtas[0]!)).toContain('开始记账');

    const clockNav = allNodes(mounted.root).find(node => node.kind === 'nav' && node.props['aria-label'] === '功能入口')!;
    expect(clockNav).toBeDefined();
    const listItems = allNodes(clockNav).filter(node => node.kind === 'li');
    expect(listItems).toHaveLength(4);

    const links = allNodes(clockNav).filter(node => node.kind === 'a');
    expect(links).toHaveLength(4);
    const hrefs = links.map(link => link.props.href ?? link.props.to);
    expect(hrefs).toEqual(['/capture', '/transactions', '/stats', '/budget']);
    expect(hrefs).not.toContain('/');
    expect(hrefs).not.toContain('/assistant');

    await dispatch(links[1]!, 'click');
    await nextTick();
    expect(mounted.router.currentRoute.value.path).toBe('/transactions');
  } finally {
    mounted.unmount();
  }
});

it('HomeView 与 HomeClockNav 满足 <= 185 行及零外链/canvas/fetch 静态门禁', () => {
  for (const rel of ['src/views/HomeView.vue', 'src/components/HomeClockNav.vue']) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code.split('\n').length, rel).toBeLessThanOrEqual(185);
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toContain('<canvas');
    expect(code, rel).not.toMatch(/https?:\/\//);
  }
});

/** 白名单外不得出现 canvas；宿主组件必须同时守卫 window 与 2D 上下文。 */
const CANVAS_HOSTS = [
  'src/components/HomeCosmos.vue',
  'src/components/transactions/TransactionsGalaxyStage.vue',
  'src/components/capture/RecordingStarCanvas.vue',
];

function listVueFiles(dir = 'src'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) return listVueFiles(rel);
    return entry.name.endsWith('.vue') ? [rel.split('\\').join('/')] : [];
  });
}

it('Canvas 仅出现在白名单宿主组件，且宿主必须守卫 window/getContext 并释放引擎', () => {
  const withCanvas = listVueFiles()
    .filter(rel => readFileSync(join(process.cwd(), rel), 'utf8').includes('<canvas'))
    .sort();
  expect(withCanvas).toEqual([...CANVAS_HOSTS].sort());

  for (const rel of CANVAS_HOSTS) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code, rel).toContain("typeof window === 'undefined'");
    expect(code, rel).toContain('.getContext');
    expect(code, rel).toContain('onBeforeUnmount');
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toMatch(/https?:\/\//);
  }
});
