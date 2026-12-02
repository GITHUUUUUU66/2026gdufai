import { readdirSync, readFileSync, statSync } from 'node:fs';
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

it('全站 Canvas 2D 白名单门禁：仅登记的 3 处组件可使用 <canvas> 且须含守卫、清理、行数与零依赖约束', () => {
  const srcDir = join(process.cwd(), 'src');
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) out.push(...walk(p));
      else if (/\.(ts|vue)$/.test(name)) out.push(p);
    }
    return out;
  };

  const whitelist = [
    'src/components/HomeCosmos.vue',
    'src/components/capture/RecordingStarCanvas.vue',
    'src/components/transactions/TransactionsGalaxyStage.vue',
  ];
  const files = walk(srcDir);
  const canvasUsers = files
    .filter(f => readFileSync(f, 'utf8').includes('<canvas'))
    .map(f => f.replace(process.cwd(), '').replace(/\\/g, '/').replace(/^\/+/, ''))
    .sort();
  expect(canvasUsers).toEqual([...whitelist].sort());

  for (const rel of whitelist) {
    const code = readFileSync(join(process.cwd(), rel), 'utf8');
    expect(code.split('\n').length, rel).toBeLessThanOrEqual(185);
    expect(code, rel).toContain('getContext');
    expect(code, rel).toContain('.stop()');
    expect(code, rel).not.toContain('fetch(');
    expect(code, rel).not.toMatch(/https?:\/\//);
  }

  const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const allDeps = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);
  for (const banned of ['three', 'echarts', 'd3', 'pixi.js', 'chart.js', 'tsparticles', 'ogl', 'canvas']) {
    expect(allDeps.has(banned), banned).toBe(false);
  }
});
