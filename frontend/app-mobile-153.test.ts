import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import ChatComposer from './src/components/chat/ChatComposer.vue';
import ChatSidebar from './src/components/chat/ChatSidebar.vue';
import { allNodes, dispatch, findNode, mountApp, mountUi } from './test-support/app-renderer';

beforeEach(() => {
  vi.stubGlobal('Document', class {});
  vi.stubGlobal('ShadowRoot', class {});
  vi.stubGlobal('document', { activeElement: null, hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('P2-1：统计页（/stats）隐藏全局 AI 悬浮触发球，避免遮挡「查账」按钮', async () => {
  const mounted = await mountApp('/stats');
  try {
    expect(allNodes(mounted.root).some(n => n.props.class === 'float-trigger')).toBe(false);
    expect(allNodes(mounted.root).some(n => n.props.id === 'assistant-float-dialog')).toBe(false);

    await mounted.router.push('/stats/');
    await nextTick();
    expect(allNodes(mounted.root).some(n => n.props.class === 'float-trigger')).toBe(false);

    await mounted.router.push('/budget');
    await nextTick();
    expect(allNodes(mounted.root).some(n => n.props.class === 'float-trigger')).toBe(true);
    expect(findNode(mounted.root, 'assistant-float-dialog')).toBeDefined();
  } finally {
    mounted.unmount();
  }
});

it('P2-2：输入区采用短占位文案并启用单行省略防换行截断', () => {
  const mounted = mountUi(ChatComposer, { modelValue: '', busy: false });
  try {
    const textarea = allNodes(mounted.root).find(n => n.kind === 'textarea')!;
    expect(String(textarea.props.placeholder).length).toBeLessThanOrEqual(10);
  } finally {
    mounted.unmount();
  }
  const composerCode = readFileSync(join(process.cwd(), 'src/components/chat/ChatComposer.vue'), 'utf8');
  expect(composerCode).toContain('white-space: nowrap');
  expect(composerCode).toContain('text-overflow: ellipsis');
});

it('P3-1：移动端打开抽屉时点击侧边栏折叠按钮触发关闭抽屉，桌面端触发折叠', async () => {
  const onToggleCollapse = vi.fn();
  const onCloseMobile = vi.fn();
  const baseProps = {
    collapsed: false,
    motionPaused: false,
    sessions: [{ id: 's1', title: '新对话', messages: [] }],
    activeSessionId: 's1',
    onToggleCollapse,
    onCloseMobile,
  };

  const mobileMounted = mountUi(ChatSidebar, { ...baseProps, mobileOpen: true });
  try {
    const btn = allNodes(mobileMounted.root).find(n => n.props.class === 'side-icon-btn')!;
    expect(btn.props['aria-label']).toBe('关闭侧边栏');
    await dispatch(btn, 'click');
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
    expect(onToggleCollapse).not.toHaveBeenCalled();
  } finally {
    mobileMounted.unmount();
  }

  onCloseMobile.mockClear();
  const desktopMounted = mountUi(ChatSidebar, { ...baseProps, mobileOpen: false });
  try {
    const btn = allNodes(desktopMounted.root).find(n => n.props.class === 'side-icon-btn')!;
    expect(btn.props['aria-label']).toBe('折叠侧边栏');
    await dispatch(btn, 'click');
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    expect(onCloseMobile).not.toHaveBeenCalled();
  } finally {
    desktopMounted.unmount();
  }
});

it('P3-1 补充：跨过 767px 后关闭移动抽屉并恢复桌面折叠', async () => {
  let onChange: ((event: { matches: boolean }) => void) | undefined;
  vi.stubGlobal('window', {
    matchMedia: () => ({
      matches: true,
      addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { onChange = listener; },
      removeEventListener: vi.fn(),
    }),
  });
  const onToggleCollapse = vi.fn();
  const onCloseMobile = vi.fn();
  const mounted = mountUi(ChatSidebar, {
    collapsed: false,
    mobileOpen: true,
    motionPaused: false,
    sessions: [{ id: 's1', title: '新对话', messages: [] }],
    activeSessionId: 's1',
    onToggleCollapse,
    onCloseMobile,
  });
  try {
    const btn = allNodes(mounted.root).find(n => n.props.class === 'side-icon-btn')!;
    expect(btn.props['aria-label']).toBe('关闭侧边栏');

    onChange?.({ matches: false });
    await nextTick();
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
    expect(btn.props['aria-label']).toBe('折叠侧边栏');

    await dispatch(btn, 'click');
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
  } finally {
    mounted.unmount();
  }
});

it('P3-2 & P3-3：移动端交互控件保持 44px 触控热区，且 index.html 已内联声明 favicon', () => {
  const composerCode = readFileSync(join(process.cwd(), 'src/components/chat/ChatComposer.vue'), 'utf8');
  const floatCode = readFileSync(join(process.cwd(), 'src/components/AssistantFloatWindow.vue'), 'utf8');
  const sidebarCode = readFileSync(join(process.cwd(), 'src/components/chat/ChatSidebar.vue'), 'utf8');
  const homeCode = readFileSync(join(process.cwd(), 'src/views/HomeView.vue'), 'utf8');
  const indexHtml = readFileSync(join(process.cwd(), 'index.html'), 'utf8');

  expect(composerCode).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*\.icon-btn,\s*\.send-circle\s*\{\s*width:\s*var\(--size-touch\);\s*height:\s*var\(--size-touch\)/);
  expect(floatCode).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*\.win-btn,\s*\.win-seg,\s*\.win-chip\s*\{\s*min-height:\s*var\(--size-touch\)/);
  expect(sidebarCode).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*\.side-icon-btn\s*\{\s*width:\s*var\(--size-touch\);\s*height:\s*var\(--size-touch\)/);
  expect(homeCode).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*\.top-btn\s*\{\s*min-height:\s*var\(--size-touch\);\s*min-width:\s*var\(--size-touch\)/);
  expect(indexHtml).toContain('<link rel="icon"');
});
