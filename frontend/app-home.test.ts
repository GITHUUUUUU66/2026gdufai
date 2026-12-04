import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { allNodes, dispatch, mountApp, visibleText } from './test-support/app-renderer';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('首页采用 ChatGPT 工作台布局、保留 3D 星空背景并零请求渲染，左侧边栏含 4 个真实业务入口', async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);

  const mounted = await mountApp('/');
  try {
    const text = visibleText(mounted.root);
    expect(text).toContain('其喵理财助手');
    expect(text).toContain('今天想记一笔，还是查查账单？');
    expect(fetchSpy).not.toHaveBeenCalled();

    // 保留 HomeCosmos 3D 星空底层与暂停星空动效开关
    expect(allNodes(mounted.root).some(n => n.kind === 'canvas' && n.props.class === 'cosmos-canvas')).toBe(true);
    expect(text).toContain('暂停星空动效');

    // ChatGPT 居中复合输入框存在（支持上传、语音、输入）
    expect(allNodes(mounted.root).some(n => n.props.id === 'home-assistant-input')).toBe(true);

    // 左侧边栏功能入口包含 4 个业务子页真实路由链接
    const nav = allNodes(mounted.root).find(node => node.kind === 'nav' && node.props['aria-label'] === '功能入口')!;
    expect(nav).toBeDefined();
    const links = allNodes(nav).filter(node => node.kind === 'a' && !String(node.props.href ?? node.props.to).includes('assistant'));
    expect(links).toHaveLength(4);
    expect(links.map(link => link.props.href ?? link.props.to)).toEqual(['/capture', '/transactions', '/stats', '/budget']);

    await dispatch(links[1]!, 'click');
    await nextTick();
    expect(mounted.router.currentRoute.value.path).toBe('/transactions');
  } finally {
    mounted.unmount();
  }
});

it('HomeView 与 ChatSidebar 满足 <= 185 行及零外链/canvas/fetch 静态门禁', () => {
  for (const rel of ['src/views/HomeView.vue', 'src/components/chat/ChatSidebar.vue']) {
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
