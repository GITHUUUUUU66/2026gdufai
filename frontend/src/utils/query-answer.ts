import type { StatsQuery, StatsResponse, TransactionListResponse, TransactionQuery } from '../types/contract';
import { formatCents } from './money';

export type QueryMetric = 'expense' | 'income' | 'net' | 'top' | 'count';
export interface QuestionPlan { query: StatsQuery; metric: QueryMetric; label: string }

export type LedgerQueryPlan =
  | { mode: 'stats'; query: StatsQuery; metric: QueryMetric; label: string }
  | { mode: 'keyword'; keyword: string; timeLabel: string; query: TransactionQuery; metric: 'expense' | 'income' | 'count' | 'search'; label: string }
  | { mode: 'range'; timeLabel: string; query: TransactionQuery; metric: 'expense' | 'income' | 'count'; label: string };

/** 所有数值均来自统计回执，金额单位只在展示时换算。 */
export function answerQuestion(question: QuestionPlan, stats: StatsResponse): string {
  const { label, metric } = question;
  if (stats.meta.isEmpty) return `${label}没有符合条件的记录。`;
  const s = stats.summary;
  if (!s.count) return `${label}有记录，计入收支的有 0 笔。`;
  if (metric === 'count') return `${label}计入收支的有 ${s.count} 笔。`;
  if (metric === 'top') return s.topCategory ? `${label}支出最多的是${s.topCategory.name}，共 ${formatCents(s.topCategory.totalCents)}。` : `${label}没有可比较的支出类别。`;
  const [title, cents] = metric === 'net' ? ['项目收支净额', s.netCents] as const : metric === 'income' ? ['收入', s.incomeCents] as const : ['支出', s.expenseCents] as const;
  return `${label}${title}为 ${formatCents(cents)}。`;
}

/** 组织关键词/自定义区间查账回答：所有金额与笔数均来自 M2 summary，零命中不静默回退类别。 */
export function answerKeywordQuery(
  plan: Extract<LedgerQueryPlan, { mode: 'keyword' | 'range' }>,
  listRes: TransactionListResponse,
): string {
  if (listRes.meta.isEmpty) {
    if (plan.mode === 'keyword') {
      const scope = plan.timeLabel || '当前范围';
      const exampleTime = plan.timeLabel || '本月';
      return `${scope}商户和备注中未找到含“${plan.keyword}”的相关账单（可另查对应类别，例如“${exampleTime}餐饮花了多少”）。`;
    }
    return `${plan.label}没有找到符合条件的记录。`;
  }
  const { count, expenseCents, incomeCents } = listRes.summary;
  if (count === 0) return `${plan.label}有相关记录，但不计入收支。`;
  const merchants = [...new Set(listRes.items.map(item => item.merchant).filter((m): m is string => Boolean(m)))].slice(0, 3);
  const merchantText = merchants.length ? `（含商户：${merchants.join('、')}）` : '';
  const truncatedHint = listRes.items.some(item => item.rawTextTruncated) ? '（备注仅展示前 200 字）' : '';
  const basis = plan.mode === 'keyword' ? '相关账单' : '';
  if (plan.metric === 'count' || plan.metric === 'search') {
    return `${plan.label}共 ${count} 笔${basis}${merchantText}，支出合计 ${formatCents(expenseCents)}，收入合计 ${formatCents(incomeCents)}。${truncatedHint}`;
  }
  const [title, cents] = plan.metric === 'income' ? ['收入合计', incomeCents] as const : ['支出合计', expenseCents] as const;
  return `${plan.label}共 ${count} 笔${basis}，${basis ? `${basis}${title}` : title}为 ${formatCents(cents)}${merchantText}。${truncatedHint}`;
}
