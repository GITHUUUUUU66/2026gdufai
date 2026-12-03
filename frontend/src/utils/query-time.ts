import type { StatsQuery } from '../types/contract';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const formatUtcDate = (d: Date): string => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;

function shiftDate(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return formatUtcDate(new Date(Date.UTC(y, m - 1, d + days)));
}

function monthBounds(year: number, month: number): { start: string; end: string; month: string } {
  const ym = `${String(year).padStart(4, '0')}-${pad2(month)}`;
  return { month: ym, start: `${ym}-01`, end: formatUtcDate(new Date(Date.UTC(year, month, 0))) };
}

export const QUERY_TIME_PATTERN =
  '(今天|今日|昨天|昨日|前天|本周|这周|上周|本月|这个月|这月|上个月|上月|今年|去年|(?:最近|近)(?:7|七)天|(?:最近|近)(?:30|三十)天|\\d{4}年\\d{1,2}月|\\d{1,2}月)';

/** 解析 stats 接口专用的固定时间维度。 */
export function parseStatsPeriod(word: string, today: string): StatsQuery {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (word === '今天') return { dimension: 'day', date: today };
  if (word === '今年' || word === '去年') return { dimension: 'year', year: String(word === '今年' ? y : y - 1) };
  if (/^(近|最近)/.test(word)) return { dimension: 'recent7' };
  if (/^上/.test(word)) return { dimension: 'month', month: m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}` };
  if (/^\d/.test(word)) {
    const [, year, month] = /^(\d{4})年(\d{1,2})月$/.exec(word)!;
    if (+month < 1 || +month > 12) throw new Error('月份须在 1 到 12 之间。');
    return { dimension: 'month', month: `${year}-${month.padStart(2, '0')}` };
  }
  return { dimension: 'month', month: today.slice(0, 7) };
}

/** 解析口语时间范围，同时给出适用的 statsQuery 与 from/to 日历边界。 */
export function resolveQueryTimeRange(
  word: string | undefined,
  today: string,
): { label: string; from?: string; to?: string; statsQuery: StatsQuery | null } {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10));
  if (!word) {
    return { label: '', statsQuery: { dimension: 'month', month: today.slice(0, 7) } };
  }
  if (word === '今天' || word === '今日') return { label: word, from: today, to: today, statsQuery: { dimension: 'day', date: today } };
  if (word === '昨天' || word === '昨日') {
    const day = shiftDate(today, -1);
    return { label: word, from: day, to: day, statsQuery: { dimension: 'day', date: day } };
  }
  if (word === '前天') {
    const day = shiftDate(today, -2);
    return { label: word, from: day, to: day, statsQuery: { dimension: 'day', date: day } };
  }
  if (word === '本周' || word === '这周' || word === '上周') {
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    const thisMon = shiftDate(today, -dow);
    return word === '上周'
      ? { label: word, from: shiftDate(thisMon, -7), to: shiftDate(thisMon, -1), statsQuery: null }
      : { label: word, from: thisMon, to: today, statsQuery: null };
  }
  if (/^(?:最近|近)(?:7|七)天$/.test(word)) return { label: word, from: shiftDate(today, -6), to: today, statsQuery: { dimension: 'recent7' } };
  if (/^(?:最近|近)(?:30|三十)天$/.test(word)) return { label: word, from: shiftDate(today, -29), to: today, statsQuery: null };
  if (word === '今年' || word === '去年') {
    const yr = String(word === '今年' ? y : y - 1);
    return { label: word, from: `${yr}-01-01`, to: `${yr}-12-31`, statsQuery: { dimension: 'year', year: yr } };
  }
  if (word === '上个月' || word === '上月') {
    const b = m === 1 ? monthBounds(y - 1, 12) : monthBounds(y, m - 1);
    return { label: word, from: b.start, to: b.end, statsQuery: { dimension: 'month', month: b.month } };
  }
  if (word === '本月' || word === '这个月' || word === '这月') {
    const b = monthBounds(y, m);
    return { label: word, from: b.start, to: b.end, statsQuery: { dimension: 'month', month: b.month } };
  }
  const ymMatch = /^(?:(\d{4})年)?(\d{1,2})月$/.exec(word);
  if (ymMatch) {
    const yr = ymMatch[1] ? Number(ymMatch[1]) : y, mo = Number(ymMatch[2]);
    if (mo < 1 || mo > 12) throw new Error('月份须在 1 到 12 之间。');
    const b = monthBounds(yr, mo);
    return { label: word, from: b.start, to: b.end, statsQuery: { dimension: 'month', month: b.month } };
  }
  const b = monthBounds(y, m);
  return { label: word, from: b.start, to: b.end, statsQuery: { dimension: 'month', month: b.month } };
}
