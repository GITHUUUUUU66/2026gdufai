import { vi } from 'vitest';
import { mockGetRecordingProgress, mockGetStats } from '../src/mock/stats';
import { mockListTransactions } from '../src/mock/db';
import { mockMonthlyAudit } from '../src/mock/audit';
import { mockLiabilityBalance } from '../src/mock/liability';
import { createRenderer, defineComponent, h, nextTick, shallowRef } from 'vue';
import { createMemoryHistory } from 'vue-router';
import type { CaptureDraft } from '@gduf/capture-flow';
import App from '../src/App.vue';
import CaptureView from '../src/views/CaptureView.vue';
import { appRoutes, createAppRouter } from '../src/router/index';

/** 只实现 Vue host 协议和表单属性，不依赖浏览器或 DOM 测试库。 */
export class TestNode {
  children: TestNode[] = [];
  parent: TestNode | null = null;
  props: Record<string, unknown> = {};
  listeners: Record<string, ((event: unknown) => void)[]> = {};
  value: unknown = '';
  selected = false;
  selectedIndex = -1;
  multiple = false;
  constructor(public kind: string, public text = '') {}
  get tagName() { return this.kind.toUpperCase(); }
  get options(): TestNode[] { return this.children.flatMap(child => child.kind === 'option' ? [child] : child.options); }
  getRootNode(): TestNode { return this.parent?.getRootNode() ?? this; }
  addEventListener(name: string, callback: (event: unknown) => void) { (this.listeners[name] ??= []).push(callback); }
  removeEventListener() {}
  setAttribute(name: string, value: unknown) { this.props[name] = value; }
  removeAttribute(name: string) { delete this.props[name]; }
  showModal() { this.props.open = true; }
  close() {
    this.props.open = false;
    const event = { target: this };
    for (const listener of this.listeners.close ?? []) listener(event);
    const handler = this.props.onClose;
    if (typeof handler === 'function') handler(event);
  }
}

const renderer = createRenderer<TestNode, TestNode>({
  createElement: tag => new TestNode(tag), createText: text => new TestNode('#text', text),
  createComment: text => new TestNode('#comment', text), setText: (node, text) => { node.text = text; },
  setElementText: (node, text) => { node.text = text; node.children = []; },
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  insert(node, parent, anchor = null) {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node); node.parent = parent;
  },
  remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null; },
  patchProp(node, key, _previous, value) {
    node.props[key] = value;
    if (key === 'value') node.value = value;
    if (key === 'selected') node.selected = Boolean(value);
    if (key === 'multiple') node.multiple = Boolean(value);
  },
  insertStaticContent(content, parent, anchor = null) {
    const node = new TestNode('#static', content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node);
    node.parent = parent;
    return [node, node];
  },
});

export function allNodes(root: TestNode): TestNode[] { return [root, ...root.children.flatMap(allNodes)]; }
export function findNode(root: TestNode, id: string): TestNode {
  const node = allNodes(root).find(item => item.props.id === id);
  if (!node) throw new Error(`找不到界面元素 ${id}`);
  return node;
}
export function visibleText(root: TestNode): string { return allNodes(root).filter(node => node.kind !== '#comment').map(node => node.text).join(' '); }

/** 只收集当前可见子树文本，跳过 hidden、关闭的 dialog 以及折叠 details 的正文。 */
export function visibleOpenText(node: TestNode): string {
  if (node.kind === '#comment' || node.props.hidden === true) return '';
  if (node.kind === 'dialog' && !node.props.open) return '';
  if (node.kind === 'details' && !node.props.open) {
    return node.children
      .filter(child => child.kind === 'summary')
      .map(visibleOpenText)
      .join(' ');
  }
  return [node.text, ...node.children.map(visibleOpenText)].filter(Boolean).join(' ');
}

/** 触发应用真实的表单事件处理器，测试不直接改变组件内部状态。 */
export async function dispatch(node: TestNode, eventName: string, value?: string): Promise<void> {
  if (value !== undefined) node.value = value;
  const event = {
    target: node,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault() { event.defaultPrevented = true; },
    stopPropagation() {},
  };
  for (const listener of node.listeners[eventName] ?? []) listener(event);
  const handler = node.props[`on${eventName[0]!.toUpperCase()}${eventName.slice(1)}`];
  if (typeof handler === 'function') await handler(event);
  await nextTick();
}

/** 挂载真实全站路由与应用壳，供路由与跨页测试使用。 */
export async function mountApp(initialPath = '/') {
  const router = createAppRouter(createMemoryHistory());
  const app = renderer.createApp(App).use(router);
  await router.push(initialPath); await router.isReady();
  const root = new TestNode('root'); app.mount(root); await nextTick();
  return { root, router, unmount: () => app.unmount() };
}

/** 挂载真正的 App 与同源路由表上的记账页，确保应用级 provide 和路由依赖都参与测试。 */
export async function mountCaptureApp() {
  const view = shallowRef<{ acceptDrafts(drafts: CaptureDraft[]): void } | null>(null);
  const CaptureWithRef = defineComponent({ setup: () => () => h(CaptureView, { ref: view }) });
  const routes = appRoutes.map(r => (r.path === '/capture' ? { ...r, component: CaptureWithRef } : r));
  const router = createAppRouter(createMemoryHistory(), routes);
  const app = renderer.createApp(App).use(router);
  await router.push('/capture'); await router.isReady();
  const root = new TestNode('root'); app.mount(root); await nextTick();
  return { root, view, router, unmount: () => app.unmount() };
}

export function mountUi(component: Parameters<typeof renderer.createApp>[0], props: Record<string, unknown>) {
  const app = renderer.createApp(component, props), root = new TestNode('root');
  app.mount(root);
  return { root, unmount: () => app.unmount() };
}

/** 记账提交流程测试将首页读取和导入请求分开。 */
export function stubCaptureFetch(client: typeof fetch) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/api/stats/liability-balance')) {
      return Promise.resolve(Response.json(mockLiabilityBalance()));
    }
    if (String(input).includes('/api/stats/recording-progress')) {
      return Promise.resolve(Response.json(mockGetRecordingProgress()));
    }
    if (String(input).includes('/api/stats?')) {
      return Promise.resolve(Response.json(mockGetStats({ dimension: 'recent7', direction: 'all' })));
    }
    if (String(input).includes('/api/audit/monthly')) {
      const month = new URL(String(input), 'http://localhost').searchParams.get('month');
      return Promise.resolve(Response.json(mockMonthlyAudit(month)));
    }
    if (String(input).includes('/api/transactions?')) {
      const page = mockListTransactions({});
      return Promise.resolve(Response.json({ ...page, items: [], page: { ...page.page, hasMore: false, nextCursor: null } }));
    }
    return client(input, init);
  });
}
