import type { CategoryItem, StatsQuery, StatsResponse } from './types/contract';
import { formatCents } from './utils/money';

type Metric = 'expense' | 'income' | 'net' | 'top' | 'count';
interface Question { query: StatsQuery; metric: Metric; label: string; caveat?: string }

/**
 * 辅助兜底：常见消费用语到预设类别的别名，仅在 #96 的 keyword 查账上线前使用。
 * 这里只做类别级归并，不代表能按商品/商户单独统计；#96 落地后商品/商户词应优先走 keyword，
 * 下方商品/品牌别名需要移除或降级。
 */
const ALIASES: Record<string, string> = {
  // 通用类别词：属于类别级归并，可继续保留。
  吃饭: '餐饮',
  早餐: '餐饮', 午餐: '餐饮', 午饭: '餐饮', 晚餐: '餐饮', 晚饭: '餐饮', 夜宵: '餐饮',
  打车: '交通', 坐车: '交通', 地铁: '交通', 公交: '交通', 高铁: '交通',
  看病: '医疗', 药: '医疗', 买药: '医疗',
  // 商品/商户/品牌词：仅为 #96 keyword 前的临时兜底，#96 落地后移除或降级。
  奶茶: '餐饮', 咖啡: '餐饮', 外卖: '餐饮', 火锅: '餐饮', 烧烤: '餐饮',
  滴滴: '交通',
  超市: '购物', 淘宝: '购物', 京东: '购物', 拼多多: '购物', 衣服: '购物',
};

/** 去掉“买/吃/喝”等消费动词，便于把“买奶茶”还原为类别关键词“奶茶”；仅供上述辅助兜底使用。 */
function normalizeConsumptionWord(value: string): string {
  return value.replace(/^(?:买|吃|喝|点|叫|来|订|整)/, '');
}
const intents: [RegExp, Metric][] = [
  [/^(?:哪类花得最多|哪一类支出最多|最大支出类别)$/, 'top'],
  [/(?:项目收支净额|收支净额|净收支)(?:是多少|多少)?$/, 'net'],
  [/(?:有几笔|有多少笔|共几笔)$/, 'count'],
  [/(?:收入了多少|收入多少|收入是多少|赚了多少)(?:钱|元)?$/, 'income'],
  [/(?:花了多少|花费多少|支出了多少|支出多少|支出是多少)(?:钱|元)?$/, 'expense'],
];

function period(word: string, today: string): StatsQuery {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (word === '今天') return { dimension: 'day', date: today };
  if (word === '今年' || word === '去年') return { dimension: 'year', year: String(word === '今年' ? y : y - 1) };
  if (/^(近|最近)/.test(word)) return { dimension: 'recent7' };
  if (/^上/.test(word)) return { dimension: 'month', month: m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` };
  if (/^\d/.test(word)) {
    const [, year, month] = /^(\d{4})年(\d{1,2})月$/.exec(word)!;
    if (+month < 1 || +month > 12) throw new Error('月份须在 1 到 12 之间。');
    return { dimension: 'month', month: `${year}-${month.padStart(2, '0')}` };
  }
  return { dimension: 'month', month: today.slice(0, 7) };
}

/** 从原问句取回压缩语法时略过的类别名内空格。 */
function originalCategoryName(text: string, subject: string, compactLength: number): string {
  if (!compactLength) return '';
  const positions = Array.from(text.matchAll(/\S/g), match => match.index!);
  const start = positions.length - subject.length;
  return text.slice(positions[start], positions[start + compactLength - 1]! + 1);
}

interface CategoryMatch { matches: CategoryItem[]; viaAlias: boolean }

function findNamedCategories(name: string, categories: readonly CategoryItem[]): CategoryMatch {
  if (!name) return { matches: [], viaAlias: false };
  const withoutParticle = name.replace(/^的/, '').replace(/\s*的$/, '');
  const names = new Set([name, withoutParticle]);
  for (const candidate of names) {
    const exact = categories.filter(category => category.name === candidate);
    if (exact.length) return { matches: exact, viaAlias: false };
  }
  for (const candidate of names) {
    const compact = candidate.replace(/\s+/g, '');
    const matches = categories.filter(category => category.name.replace(/\s+/g, '') === compact);
    if (matches.length) return { matches, viaAlias: false };
  }
  const normalized = withoutParticle.replace(/\s+/g, '');
  const alias = ALIASES[normalized] ?? ALIASES[normalizeConsumptionWord(normalized)];
  return { matches: categories.filter(category => category.name === alias), viaAlias: Boolean(alias) };
}

/** 解析时间标签和类别字典，只向统计服务传参数。 */
export function parseQuestion(question: string, categories: readonly CategoryItem[], today: string): Question {
  const original = question.replace(/[？?。\s]+$/, '');
  const input = original.replace(/\s+/g, '').replace(/^(?:请问|帮我查一下)/, '');
  const match = /^(今天|本月|这个月|这月|上个月|上月|今年|去年|(?:最近|近)[7七]天|\d{4}年\d{1,2}月)(?:我(?:的)?)?(.+)$/.exec(input);
  if (!match) throw new Error('请指定一个时间，例如“上个月吃饭花了多少”或“近七天哪类花得最多”。');
  const [, time, subject] = match;
  const found = intents.find(([pattern]) => pattern.test(subject));
  if (!found) throw new Error('可以查支出、收入、净收支、笔数或支出最多的类别，请换个问法。');
  const [pattern, metric] = found;
  const name = originalCategoryName(original, subject, subject.replace(pattern, '').length);
  const categoryName = name.replace(/^的/, '');
  const direction = metric === 'top' ? 'expense' : metric === 'expense' || metric === 'income' ? metric : 'all';
  const { matches, viaAlias } = findNamedCategories(name, categories);
  if (categoryName && !matches.length) {
    throw new Error(`类别列表中没有“${categoryName}”，暂不支持按商品单独统计。可以问“本月餐饮花了多少”“上个月哪类花得最多”或“今天有几笔”，也可以到账单明细按商户核对。`);
  }
  const selected = matches.filter(category => direction === 'all' || category.kind === direction);
  if (matches.length && !selected.length) throw new Error('这个类别与所问的收支方向不符，请核对。');
  if (new Set(selected.map(category => category.name)).size > 1) {
    throw new Error(`“${name}”与多个类别相似，请按类别原名输入。`);
  }
  const categoryIds = selected.length ? selected.map(category => category.id) : undefined;
  const caveat = viaAlias && selected[0]
    ? `“${categoryName}”目前归入${selected[0].name}，以下为${selected[0].name}合计；暂不支持按商品或商户单独统计。`
    : undefined;
  return {
    metric,
    label: time + (selected[0]?.name ?? ''),
    caveat,
    query: { ...period(time, today), direction, ...(categoryIds && { categoryIds }) },
  };
}

/** 所有数值均来自统计回执，金额单位只在展示时换算。 */
export function answerQuestion(question: Question, stats: StatsResponse): string {
  const { label, metric } = question;
  const prefix = question.caveat ? `${question.caveat}\n` : '';
  if (stats.meta.isEmpty) return `${prefix}${label}没有符合条件的记录。`;
  const s = stats.summary;
  if (!s.count) return `${prefix}${label}有记录，计入收支的有 0 笔。`;
  if (metric === 'count') return `${prefix}${label}计入收支的有 ${s.count} 笔。`;
  if (metric === 'top') return s.topCategory ? `${prefix}${label}支出最多的是${s.topCategory.name}，共 ${formatCents(s.topCategory.totalCents)}。` : `${prefix}${label}没有可比较的支出类别。`;
  const [title, cents] = metric === 'net' ? ['项目收支净额', s.netCents] as const : metric === 'income' ? ['收入', s.incomeCents] as const : ['支出', s.expenseCents] as const;
  return `${prefix}${label}${title}为 ${formatCents(cents)}。`;
}
