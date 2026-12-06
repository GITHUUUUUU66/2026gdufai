import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';
import type { BudgetItem, CategoryItem } from './src/types/contract';

vi.mock('./src/api/index', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./src/api/index')>()),
  getBudgets: vi.fn(),
  getCategories: vi.fn(),
  putBudget: vi.fn(),
  deleteBudget: vi.fn(),
}));

import { deleteBudget, getBudgets, getCategories, putBudget } from './src/api/index';
import BudgetForm from './src/components/BudgetForm.vue';
import BudgetView from './src/views/BudgetView.vue';
import { mockDeleteBudget, mockGetBudgets, mockPutBudget } from './src/mock/db';

const categories: CategoryItem[] = [
  { id: 1, name: '餐饮', kind: 'expense', color: '#f97316', icon: 'food', isPreset: true, isActive: true },
  { id: 2, name: '工资', kind: 'income', color: '#16a34a', icon: 'money', isPreset: true, isActive: true },
];

const novemberBudget: BudgetItem = {
  id: 11,
  scope: 'total',
  category: null,
  amountCents: 150000,
  spentCents: 117000,
  remainingCents: 33000,
  usageRatio: 0.78,
  level: 'normal',
  alertThresholds: [80, 100],
};

/** 等待 onMounted 中的异步加载完成。 */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

function buttonByText(root: Parameters<typeof visibleText>[0], text: string) {
  const button = allNodes(root).find((node) => node.kind === 'button' && visibleText(node).includes(text));
  if (!button) {
    throw new Error(`找不到按钮 ${text}`);
  }
  return button;
}

beforeEach(() => {
  vi.stubGlobal('Document', class Document {});
  vi.stubGlobal('ShadowRoot', class ShadowRoot {});
  vi.stubGlobal('document', { activeElement: null });
  vi.mocked(getCategories).mockReset().mockResolvedValue(categories);
  vi.mocked(getBudgets).mockReset().mockImplementation(async (month) => (month === '2026-11' ? [novemberBudget] : []));
  vi.mocked(putBudget).mockReset().mockResolvedValue(novemberBudget);
  vi.mocked(deleteBudget).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('编辑历史预算时保留 101–200 的附加阈值', async () => {
  const mounted = mountUi(BudgetForm, {
    month: '2026-11',
    categories,
    editing: { ...novemberBudget, alertThresholds: [120, 200] },
  });
  try {
    await settle();
    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    await settle();
    expect(putBudget).toHaveBeenCalledWith(
      expect.objectContaining({ alertThresholds: [120, 200] })
    );
  } finally {
    mounted.unmount();
  }
});

it('历史附加阈值可编辑删除，删除后不再提交', async () => {
  const mounted = mountUi(BudgetForm, {
    month: '2026-11',
    categories,
    editing: { ...novemberBudget, alertThresholds: [80, 100, 120] },
  });
  try {
    await settle();
    expect(findNode(mounted.root, 'budget-extra-threshold-0').value).toBe('120');
    await dispatch(findNode(mounted.root, 'budget-extra-remove-0'), 'click');
    expect(allNodes(mounted.root).some(node => node.props.id === 'budget-extra-threshold-0')).toBe(false);

    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    await settle();
    expect(putBudget).toHaveBeenCalledWith(
      expect.objectContaining({ alertThresholds: [80, 100] })
    );
  } finally {
    mounted.unmount();
  }
});

it('去重后超过 5 个阈值时提示并阻止提交，不静默截断', async () => {
  const mounted = mountUi(BudgetForm, {
    month: '2026-11',
    categories,
    editing: { ...novemberBudget, alertThresholds: [10, 20, 30, 40, 50, 60] },
  });
  try {
    await settle();
    expect(visibleText(mounted.root)).toContain('最多 5 个');
    const submitBtn = allNodes(mounted.root).find(node => node.kind === 'button' && node.props.type === 'submit')!;
    expect(submitBtn.props.disabled).toBe(true);

    const form = allNodes(mounted.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    expect(putBudget).not.toHaveBeenCalled();
  } finally {
    mounted.unmount();
  }
});

it('预算进度按分向下取整，normal 状态不会显示成 80%', async () => {
  vi.mocked(getBudgets).mockImplementation(async (month) => (month === '2026-11'
    ? [{ ...novemberBudget, amountCents: 50000, spentCents: 39999, remainingCents: 10001, usageRatio: 0.8, level: 'normal' }]
    : []));
  const mounted = mountUi(BudgetView, {});
  try {
    await settle();
    const monthInput = findNode(mounted.root, 'budget-month-input');
    await dispatch(monthInput, 'input', '2026-11');
    await dispatch(monthInput, 'change');
    await settle();

    const progress = allNodes(mounted.root).find((node) => node.props.role === 'progressbar')!;
    expect(progress.props['aria-valuenow']).toBe(79);
  } finally {
    mounted.unmount();
  }
});

it('切换月份时退出编辑态，不会把旧预算保存到新月份', async () => {
  const mounted = mountUi(BudgetView, {});
  try {
    await settle();
    const monthInput = findNode(mounted.root, 'budget-month-input');
    await dispatch(monthInput, 'input', '2026-11');
    await dispatch(monthInput, 'change');
    await settle();
    expect(visibleText(mounted.root)).toContain('月度总预算');

    await dispatch(buttonByText(mounted.root, '编辑'), 'click');
    expect(visibleText(mounted.root)).toContain('保存修改');
    expect(findNode(mounted.root, 'budget-amount').value).toBe('1500.00');

    await dispatch(monthInput, 'input', '2026-12');
    await dispatch(monthInput, 'change');
    await settle();

    expect(visibleText(mounted.root)).not.toContain('保存修改');
    expect(visibleText(mounted.root)).toContain('新增预算');
    expect(findNode(mounted.root, 'budget-amount').value).toBe('');
    expect(vi.mocked(getBudgets)).toHaveBeenLastCalledWith('2026-12');
  } finally {
    mounted.unmount();
  }
});

it('校验预算金额与内联 0–200 阈值，非法输入实时置灰，0 表示关闭提醒', async () => {
  const mounted = mountUi(BudgetForm, { month: '2026-11', categories, editing: null });
  try {
    const form = allNodes(mounted.root).find((node) => node.kind === 'form')!;
    const submitBtn = allNodes(mounted.root).find((node) => node.kind === 'button' && node.props.type === 'submit')!;
    expect(submitBtn.props.disabled).toBe(true);

    await dispatch(findNode(mounted.root, 'budget-amount'), 'input', '0');
    expect(visibleText(mounted.root)).toContain('请输入大于 0 的预算金额');
    expect(submitBtn.props.disabled).toBe(true);
    await dispatch(form, 'submit');
    expect(putBudget).not.toHaveBeenCalled();

    await dispatch(findNode(mounted.root, 'budget-amount'), 'input', '1200.50');
    expect(submitBtn.props.disabled).toBe(false);

    // 101–200 现在是合法阈值，> 200 才置灰
    await dispatch(findNode(mounted.root, 'budget-early-threshold'), 'input', '150');
    expect(submitBtn.props.disabled).toBe(false);
    await dispatch(findNode(mounted.root, 'budget-early-threshold'), 'input', '201');
    expect(submitBtn.props.disabled).toBe(true);
    expect(visibleText(mounted.root)).toContain('0–200');

    await dispatch(findNode(mounted.root, 'budget-early-threshold'), 'input', '75');
    await dispatch(findNode(mounted.root, 'budget-full-threshold'), 'input', '100');
    expect(submitBtn.props.disabled).toBe(false);
    await dispatch(form, 'submit');
    await settle();

    expect(putBudget).toHaveBeenCalledWith({
      month: '2026-11',
      scope: 'total',
      categoryId: null,
      amountCents: 120050,
      alertThresholds: [75, 100],
    });
  } finally {
    mounted.unmount();
  }
});

it('mock 预算按 key 幂等覆盖并可删除', () => {
  const first = mockPutBudget({
    month: '2030-01',
    scope: 'total',
    categoryId: null,
    amountCents: 10000,
    alertThresholds: [80],
  });
  const second = mockPutBudget({
    month: '2030-01',
    scope: 'total',
    categoryId: null,
    amountCents: 20000,
    alertThresholds: [],
  });

  expect(second.id).toBe(first.id);
  expect(mockGetBudgets('2030-01')).toEqual([second]);
  expect(second.remainingCents).toBe(20000);

  mockDeleteBudget(second.id);
  expect(mockGetBudgets('2030-01')).toEqual([]);
});

it('BudgetView 使用 dialog 弹窗控制表单显隐，且 BudgetForm 支持 80/100 快捷开关与预算文案', async () => {
  const mounted = mountUi(BudgetView, {});
  try {
    await settle();
    const monthInput = findNode(mounted.root, 'budget-month-input');
    await dispatch(monthInput, 'input', '2026-11');
    await dispatch(monthInput, 'change');
    await settle();
    const dialog = allNodes(mounted.root).find(node => node.kind === 'dialog')!;
    expect(Boolean(dialog.props.open)).toBe(false);
    expect(visibleText(mounted.root)).toContain('预算：');
    expect(visibleText(mounted.root)).not.toContain('限额：');

    await dispatch(buttonByText(mounted.root, '新增预算'), 'click');
    expect(dialog.props.open).toBe(true);

    const switches = allNodes(mounted.root).filter(node => node.kind === 'input' && node.props.role === 'switch');
    expect(switches).toHaveLength(2);
    await dispatch(buttonByText(mounted.root, '取消'), 'click');
    expect(dialog.props.open).toBe(false);
  } finally {
    mounted.unmount();
  }
});
+
it('输入 0 视为关闭对应提醒并过滤为有效阈值数组，全部置 0 提交空数组', async () => {
  const mounted = mountUi(BudgetForm, { month: '2026-11', categories, editing: null });
  try {
    const form = allNodes(mounted.root).find((node) => node.kind === 'form')!;
    const submitBtn = allNodes(mounted.root).find((node) => node.kind === 'button' && node.props.type === 'submit')!;
    await dispatch(findNode(mounted.root, 'budget-amount'), 'input', '100.00');
    await dispatch(findNode(mounted.root, 'budget-early-threshold'), 'input', '0');
    expect(visibleText(mounted.root)).toContain('0% 表示关闭该项提醒');
    expect(submitBtn.props.disabled).toBe(false);
    await dispatch(form, 'submit');
    expect(putBudget).toHaveBeenLastCalledWith(expect.objectContaining({ alertThresholds: [100] }));

    await dispatch(findNode(mounted.root, 'budget-amount'), 'input', '100.00');
    await dispatch(findNode(mounted.root, 'budget-early-threshold'), 'input', '0');
    await dispatch(findNode(mounted.root, 'budget-full-threshold'), 'input', '0');
    await dispatch(form, 'submit');
    expect(putBudget).toHaveBeenLastCalledWith(expect.objectContaining({ alertThresholds: [] }));
  } finally {
    mounted.unmount();
  }
});

it('预算刚好用完与超出预算分别显示对应状态', async () => {
  vi.mocked(getBudgets).mockResolvedValue([
    { ...novemberBudget, spentCents: 150000, remainingCents: 0, usageRatio: 1, level: 'over' },
    { ...novemberBudget, id: 12, scope: 'category', category: { id: 1, name: '餐饮' },
      spentCents: 150001, remainingCents: -1, usageRatio: 1, level: 'over' },
  ]);
  const mounted = mountUi(BudgetView, {});
  try {
    await settle();
    const cards = allNodes(mounted.root).filter((node) => node.kind === 'article');
    expect(visibleText(cards[0]!)).toContain('预算已用完');
    expect(visibleText(cards[1]!)).toContain('已超支');
    expect(visibleText(cards[1]!)).toContain('超出');
  } finally {
    mounted.unmount();
  }
});

it('快速切换月份时忽略上一月份迟到的预算列表', async () => {
  const older = Promise.withResolvers<BudgetItem[]>();
  const newer = Promise.withResolvers<BudgetItem[]>();
  vi.mocked(getBudgets).mockImplementation(async (month) => {
    if (month === '2029-01') return older.promise;
    if (month === '2029-02') return newer.promise;
    return [];
  });
  const mounted = mountUi(BudgetView, {});
  try {
    await settle();
    const monthInput = findNode(mounted.root, 'budget-month-input');
    await dispatch(monthInput, 'input', '2029-01');
    const olderChange = dispatch(monthInput, 'change');
    await dispatch(monthInput, 'input', '2029-02');
    const newerChange = dispatch(monthInput, 'change');
    newer.resolve([]);
    await newerChange;
    await settle();
    older.resolve([novemberBudget]);
    await olderChange;
    await settle();
    expect(visibleText(mounted.root)).toContain('该月份暂未设置预算');
    expect(allNodes(mounted.root).some((node) => node.kind === 'article')).toBe(false);
  } finally {
    older.resolve([]);
    newer.resolve([]);
    mounted.unmount();
  }
});
