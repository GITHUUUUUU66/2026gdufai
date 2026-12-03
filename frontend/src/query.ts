import type { CategoryItem } from './types/contract';
import {
  answerKeywordQuery,
  answerQuestion,
  type LedgerQueryPlan,
  type QueryMetric as Metric,
  type QuestionPlan as Question,
} from './utils/query-answer';
import { parseStatsPeriod, QUERY_TIME_PATTERN, resolveQueryTimeRange } from './utils/query-time';

export { answerKeywordQuery, answerQuestion, type LedgerQueryPlan };

/** 仅保留通用类别词映射；商品/商户/品牌词统一走 #96 的 keyword 查账。 */
const ALIASES: Record<string, string> = {
  吃饭: '餐饮',
  早饭: '餐饮', 早餐: '餐饮', 午餐: '餐饮', 午饭: '餐饮', 晚餐: '餐饮', 晚饭: '餐饮', 夜宵: '餐饮',
  打车: '交通', 坐车: '交通', 地铁: '交通', 公交: '交通', 高铁: '交通',
  看病: '医疗', 药: '医疗', 买药: '医疗',
};

/** 去掉“买/吃/喝”等消费动词，便于提取通用类别或商户/商品关键词。 */
function normalizeConsumptionWord(value: string): string {
  return value.replace(/^(?:花在|买|吃|喝|点|叫|来|订|整|充|缴|交|付|在|去|给|坐)+/, '');
}
const intents: [RegExp, Metric][] = [
  [/^(?:哪类花得最多|哪一类支出最多|最大支出类别)$/, 'top'],
  [/(?:项目收支净额|收支净额|净收支)(?:是多少|多少)?$/, 'net'],
  [/(?:有几笔|有多少笔|共几笔|多少笔|几笔)$/, 'count'],
  [/(?:收入了多少|收入多少|收入是多少|赚了多少|进账多少|进账了多少)(?:钱|元)?$/, 'income'],
  [/(?:花了多少|花费多少|支出了多少|支出多少|支出是多少|消费了多少|消费多少|用了多少|花多少)(?:钱|元)?$/, 'expense'],
];

/** 从原问句取回压缩语法时略过的类别名内空格。 */
function originalCategoryName(text: string, subject: string, compactLength: number): string {
  if (!compactLength) return '';
  const positions = Array.from(text.matchAll(/\S/g), match => match.index!);
  const start = positions.length - subject.length;
  return text.slice(positions[start], positions[start + compactLength - 1]! + 1);
}

interface CategoryMatch { matches: CategoryItem[] }

function findNamedCategories(name: string, categories: readonly CategoryItem[]): CategoryMatch {
  if (!name) return { matches: [] };
  const withoutParticle = name.replace(/^的/, '').replace(/\s*的$/, '');
  const names = new Set([name, withoutParticle]);
  for (const candidate of names) {
    const exact = categories.filter(category => category.name === candidate);
    if (exact.length) return { matches: exact };
  }
  for (const candidate of names) {
    const compact = candidate.replace(/\s+/g, '');
    const matches = categories.filter(category => category.name.replace(/\s+/g, '') === compact);
    if (matches.length) return { matches };
  }
  const normalized = withoutParticle.replace(/\s+/g, '');
  const alias = ALIASES[normalized] ?? ALIASES[normalizeConsumptionWord(normalized)];
  return { matches: categories.filter(category => category.name === alias) };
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
  const { matches } = findNamedCategories(name, categories);
  if (categoryName && !matches.length) {
    throw new Error(`类别列表中没有“${categoryName}”，暂不支持按商品单独统计。可以问“本月餐饮花了多少”“上个月哪类花得最多”或“今天有几笔”，也可以到账单明细按商户核对。`);
  }
  const selected = matches.filter(category => direction === 'all' || category.kind === direction);
  if (matches.length && !selected.length) throw new Error('这个类别与所问的收支方向不符，请核对。');
  if (new Set(selected.map(category => category.name)).size > 1) {
    throw new Error(`“${name}”与多个类别相似，请按类别原名输入。`);
  }
  const categoryIds = selected.length ? selected.map(category => category.id) : undefined;
  return {
    metric,
    label: time + (selected[0]?.name ?? ''),
    query: { ...parseStatsPeriod(time, today), direction, ...(categoryIds && { categoryIds }) },
  };
}

/**
 * 双轨查账路由（#96 v1.10）：
 * 精确匹配类别名或通用类别别名走 /api/stats（或自定义时间范围）；
 * 其余非空商品/商户词优先走 GET /api/transactions?keyword=...&entryType=all，且仅明确方向时传 direction。
 */
export function planLedgerQuery(question: string, categories: readonly CategoryItem[], today: string): LedgerQueryPlan {
  const original = question.trim().replace(/[？?！!。，,\s]+$/, '').replace(/(?:吗|呢|啊|呀|吧)+$/, '').replace(/[？?！!。，,\s]+$/, '');

  const metricInput = original.replace(/\s+/g, '').replace(/^(?:请问|帮我查一下|帮我查下|帮我看看|帮我算一下|帮我算下|查一下|查下|看看|算一下|算下|，|,)+/, '');
  const metricMatch = new RegExp(`^${QUERY_TIME_PATTERN}?(?:我(?:的)?)?(.+)$`).exec(metricInput);
  if (metricMatch) {
    const [, timeWord, subject] = metricMatch;
    const found = intents.find(([pattern]) => pattern.test(subject));
    if (found) {
      const [pattern, metric] = found;
      const rawName = originalCategoryName(original, subject, subject.replace(pattern, '').length).trim();
      const cleanName = rawName.replace(/^的/, '').replace(/\s*的$/, '').trim();
      const time = resolveQueryTimeRange(timeWord, today);
      const direction = metric === 'top' ? 'expense' : metric === 'expense' || metric === 'income' ? metric : 'all';
      const { matches } = findNamedCategories(rawName, categories);

      if (matches.length || !cleanName) {
        if (!timeWord && !cleanName) throw new Error('请指定一个时间，例如“上个月吃饭花了多少”或“近七天哪类花得最多”。');
        const selected = matches.filter(category => direction === 'all' || category.kind === direction);
        if (matches.length && !selected.length) throw new Error('这个类别与所问的收支方向不符，请核对。');
        if (new Set(selected.map(category => category.name)).size > 1) throw new Error(`“${rawName}”与多个类别相似，请按类别原名输入。`);
        const timeLabel = time.label || '本月';
        const label = timeLabel + (selected[0]?.name ?? '');
        if (time.statsQuery) {
          const categoryIds = selected.length ? selected.map(category => category.id) : undefined;
          return { mode: 'stats', metric, label, query: { ...time.statsQuery, direction, ...(categoryIds && { categoryIds }) } };
        }
        if (metric === 'top' || metric === 'net' || selected.length > 1) {
          throw new Error('本周/上周/近30天暂支持单类别或关键词的支出、收入与笔数查询。');
        }
        return {
          mode: 'range',
          timeLabel: time.label,
          metric,
          label,
          query: {
            ...(time.from ? { from: time.from } : {}),
            ...(time.to ? { to: time.to } : {}),
            ...(direction !== 'all' ? { direction } : {}),
            ...(selected[0] ? { categoryId: selected[0].id } : {}),
            entryType: 'normal',
            limit: 5,
          },
        };
      }

      if (metric === 'top' || metric === 'net') {
        throw new Error('按关键词查账仅支持支出、收入或笔数查询，例如“这个月买奶茶花了多少”。');
      }
      const stripped = normalizeConsumptionWord(cleanName).replace(/^的/, '').trim() || cleanName;
      const prefix = time.label ? `${time.label}` : '';
      return {
        mode: 'keyword',
        keyword: stripped,
        timeLabel: time.label,
        metric,
        label: `${prefix}「${stripped}」`,
        query: {
          ...(time.from ? { from: time.from } : {}),
          ...(time.to ? { to: time.to } : {}),
          ...(direction !== 'all' ? { direction } : {}),
          keyword: stripped,
          entryType: 'all',
          limit: 5,
        },
      };
    }
  }

  const searchInput = original.replace(/\s+/g, '').replace(/^(?:请问|帮我|请)+/, '');
  const searchMatch = new RegExp(`^${QUERY_TIME_PATTERN}?(?:我(?:的)?)?(?:查一下|查下|搜索|搜一下|搜下|找一下|找下|看看)(.+)$`).exec(searchInput);
  if (searchMatch) {
    const [, timeWord, subject] = searchMatch;
    const rawTerm = originalCategoryName(original, subject, subject.length).trim().replace(/^的/, '').replace(/\s*的$/, '').trim();
    const keyword = normalizeConsumptionWord(rawTerm).replace(/^的/, '').trim() || rawTerm;
    if (keyword) {
      const time = resolveQueryTimeRange(timeWord, today);
      const prefix = time.label ? `${time.label}` : '';
      return {
        mode: 'keyword',
        keyword,
        timeLabel: time.label,
        metric: 'search',
        label: `${prefix}「${keyword}」`,
        query: {
          ...(time.from ? { from: time.from } : {}),
          ...(time.to ? { to: time.to } : {}),
          keyword,
          entryType: 'all',
          limit: 5,
        },
      };
    }
  }

  throw new Error('可以问“上个月吃饭花了多少”“这个月买奶茶花了多少钱”或“查一下奶茶”，请换个问法。');
}
