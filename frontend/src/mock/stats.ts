import type {
  RecordingProgress,
  RecordingStage,
  StatsBucket,
  StatsCategory,
  StatsQuery,
  StatsResponse,
  TopCategory,
  TransactionItem,
} from '../types/contract';
import { nowIso, recent7Keys, toDateKey } from '../utils/datetime';
import { DEMO_TODAY, MOCK_CATEGORIES } from './data';
import { getMockTransactions } from './db';

function isPresetCategory(categoryId: number): boolean {
  for (const cat of MOCK_CATEGORIES) {
    if (cat.id === categoryId) {
      return cat.isPreset;
    }
  }
  return false;
}

function buildBucketCategories(bucketTxs: TransactionItem[], bucketExp: number, bucketInc: number): StatsCategory[] {
  const map = new Map<number, StatsCategory>();
  for (const tx of bucketTxs) {
    if (!tx.category) continue;
    const prev = map.get(tx.category.id);
    if (prev) {
      prev.totalCents += tx.amountCents;
      prev.count += 1;
    } else {
      map.set(tx.category.id, {
        categoryId: tx.category.id,
        name: tx.category.name,
        kind: tx.direction,
        color: tx.category.color,
        custom: !isPresetCategory(tx.category.id),
        totalCents: tx.amountCents,
        count: 1,
        ratio: 0,
      });
    }
  }
  const result: StatsCategory[] = [];
  for (const entry of map.values()) {
    const dirTotal = entry.kind === 'expense' ? bucketExp : bucketInc;
    entry.ratio = dirTotal > 0 ? Number((entry.totalCents / dirTotal).toFixed(4)) : 0;
    result.push(entry);
  }
  return result;
}

/**
 * 模拟按维度聚合统计，对齐契约 range/summary/buckets/meta 全部字段。
 * @param query 统计请求参数
 */
export function mockGetStats(query: StatsQuery, recentAnchor = DEMO_TODAY): StatsResponse {
  const direction = query.direction ?? 'expense';
  const keys =
    query.dimension === 'recent7'
      ? recent7Keys(recentAnchor)
      : [query.month ?? query.date ?? query.year ?? DEMO_TODAY.slice(0, 7)];

  const allTransactions = getMockTransactions().filter(
    tx => !query.categoryIds?.length || (tx.category && query.categoryIds.includes(tx.category.id)),
  );

  const buckets: StatsBucket[] = [];
  const overallCatMap = new Map<number, TopCategory & { kind: 'expense' | 'income' }>();
  let totalExpenseCents = 0;
  let totalIncomeCents = 0;
  let totalCount = 0;
  let hasRecords = false;

  for (const period of keys) {
    let bucketExp = 0;
    let bucketInc = 0;
    let bucketCount = 0;
    const dirTxs: TransactionItem[] = [];

    for (const tx of allTransactions) {
      const txKey = query.dimension === 'recent7' ? toDateKey(tx.occurredAt) : tx.occurredAt.slice(0, period.length);
      if (txKey !== period || tx.status !== 'confirmed' || (direction !== 'all' && tx.direction !== direction)) {
        continue;
      }
      hasRecords = true;
      if ((tx.entryType ?? 'normal') !== 'normal') continue;

      bucketCount += 1;
      if (tx.direction === 'expense') bucketExp += tx.amountCents;
      if (tx.direction === 'income') bucketInc += tx.amountCents;
      if ((direction === 'all' || tx.direction === direction) && tx.category) {
        dirTxs.push(tx);
        const prevTop = overallCatMap.get(tx.category.id);
        if (prevTop) {
          prevTop.totalCents += tx.amountCents;
        } else {
          overallCatMap.set(tx.category.id, {
            categoryId: tx.category.id,
            name: tx.category.name,
            kind: tx.direction,
            totalCents: tx.amountCents,
            ratio: 0,
          });
        }
      }
    }

    buckets.push({
      period,
      expenseCents: bucketExp,
      incomeCents: bucketInc,
      count: bucketCount,
      categories: buildBucketCategories(dirTxs, bucketExp, bucketInc),
    });
    totalExpenseCents += bucketExp;
    totalIncomeCents += bucketInc;
    totalCount += bucketCount;
  }

  const topKind = direction === 'income' ? 'income' : 'expense';
  const targetTotal = topKind === 'expense' ? totalExpenseCents : totalIncomeCents;
  let topCategory: TopCategory | null = null;
  for (const item of overallCatMap.values()) {
    if (item.kind !== topKind) continue;
    const ratio = targetTotal > 0 ? Number((item.totalCents / targetTotal).toFixed(4)) : 0;
    if (!topCategory || item.totalCents > topCategory.totalCents) {
      topCategory = { categoryId: item.categoryId, name: item.name, totalCents: item.totalCents, ratio };
    }
  }

  return {
    dimension: query.dimension,
    range: {
      start: keys[0] ?? DEMO_TODAY,
      end: keys[keys.length - 1] ?? DEMO_TODAY,
    },
    direction,
    summary: {
      expenseCents: totalExpenseCents,
      incomeCents: totalIncomeCents,
      netCents: totalIncomeCents - totalExpenseCents,
      count: totalCount,
      topCategory,
    },
    buckets,
    meta: {
      unit: 'cent',
      basis: { dateField: 'occurred_date', timezone: 'Asia/Shanghai', includeVoid: false },
      generatedAt: nowIso(),
      isEmpty: !hasRecords,
    },
  };
}

/** 与后端契约 §2.12 保持一致的成长阶段阈值。 */
const RECORDING_STAGES: readonly RecordingStage[] = [
  { level: 1, name: '星芽', thresholdDays: 0 },
  { level: 2, name: '星苗', thresholdDays: 1 },
  { level: 3, name: '星树', thresholdDays: 3 },
  { level: 4, name: '星林', thresholdDays: 7 },
  { level: 5, name: '星系', thresholdDays: 14 },
  { level: 6, name: '星海', thresholdDays: 30 },
];

/** 模拟累计记账进度；口径为正常已确认账单按发生日去重，未来日期不计。 */
export function mockGetRecordingProgress(recentAnchor = DEMO_TODAY): RecordingProgress {
  const totalRecordedDays = new Set(
    getMockTransactions()
      .filter(tx => tx.status === 'confirmed'
        && (tx.entryType ?? 'normal') === 'normal'
        && tx.occurredDate <= recentAnchor)
      .map(tx => tx.occurredDate),
  ).size;

  let stage = RECORDING_STAGES[0]!;
  let nextStage: RecordingStage | null = null;
  for (const candidate of RECORDING_STAGES) {
    if (totalRecordedDays >= candidate.thresholdDays) {
      stage = candidate;
    } else {
      nextStage = candidate;
      break;
    }
  }

  const week = mockGetStats({ dimension: 'recent7', direction: 'all' }, recentAnchor);
  return {
    totalRecordedDays,
    today: recentAnchor,
    stage,
    nextStage,
    daysToNextStage: nextStage === null ? null : nextStage.thresholdDays - totalRecordedDays,
    recent7: week.buckets,
  };
}
