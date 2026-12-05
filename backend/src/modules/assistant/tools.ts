import { DEFAULT_AUDIT_CONFIG, type AuditConfig } from '../../config/audit.ts';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../shared/errors.ts';
import { formatCents } from '../../shared/money.ts';
import { buildMonthlyAudit } from '../audit/index.ts';
import { listBudgets } from '../budget/index.ts';
import type { CaptureDraft, CaptureExtractor } from '../capture/index.ts';
import { listCategoryItems } from '../ledger/repository.ts';
import {
  buildRecordingProgress,
  buildStats,
  type StatsDimension,
  type StatsDirection,
  type StatsQuery
} from '../ledger/stats.ts';
import { listTransactions, type TransactionListQuery } from '../ledger/transactions.ts';
import type { ResponsesToolDefinition } from './types.ts';

/** Agent 工具执行上下文。 */
export interface AssistantToolContext {
  readonly db: Db;
  readonly userId: string;
  readonly sentAt: string;
  readonly captureExtractor: CaptureExtractor;
  readonly collectedDrafts: CaptureDraft[];
  /** 月度审计阈值；缺省使用契约默认值。 */
  readonly auditConfig?: AuditConfig;
}

const DEFAULT_TRANSACTION_LIMIT = 10;
const MAX_TRANSACTION_LIMIT = 20;
/** 单次对话收集的草稿总数上限，避免工具循环无限累积。 */
export const MAX_COLLECTED_DRAFTS = 20;

/** 注册给 Responses API 模型的全部受控后端工具（扁平结构）。 */
export const ASSISTANT_TOOLS: readonly ResponsesToolDefinition[] = [
  {
    type: 'function',
    name: 'get_categories',
    description: '获取可用记账类别列表（停用类别不参与，包含类别 id、名称、收支方向 kind 及关键词）。',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'query_stats',
    description:
      '按时间维度查询收支统计（支出、收入、收支净额、笔数、最高支出类别及可选类别拆分）。所有统计金额均以 M2 为准。',
    parameters: {
      type: 'object',
      properties: {
        dimension: {
          type: 'string',
          enum: ['day', 'month', 'year', 'recent7'],
          description: '统计维度：day（某天）、month（某月）、year（某年）、recent7（近7天）'
        },
        date: { type: 'string', description: 'dimension=day 时传入 YYYY-MM-DD' },
        month: { type: 'string', description: 'dimension=month 时传入 YYYY-MM' },
        year: { type: 'string', description: 'dimension=year 时传入 YYYY' },
        direction: {
          type: 'string',
          enum: ['all', 'expense', 'income'],
          description: '收支方向筛选，默认 all'
        },
        breakdownBy: {
          type: 'string',
          enum: ['category'],
          description: '传入 category 时按类别汇总拆分'
        },
        categoryIds: {
          type: 'array',
          items: { type: 'integer' },
          description: '可选，按类别 id 数组筛选'
        }
      },
      required: ['dimension']
    }
  },
  {
    type: 'function',
    name: 'list_transactions',
    description:
      '按日期范围、类别、收支方向、记录类型或商户/备注关键词（keyword）查询账单明细及全量筛选汇总。查询奶茶、咖啡、瑞幸等特定商品/品牌/商户花费时，优先传 keyword（主体词）与 entryType="all"，并直接采用 summary 合计。',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: '起始日期 YYYY-MM-DD（含）' },
        to: { type: 'string', description: '结束日期 YYYY-MM-DD（含）' },
        categoryId: { type: 'integer', description: '按类别 id 筛选' },
        direction: { type: 'string', enum: ['expense', 'income'] },
        keyword: {
          type: 'string',
          description: '按商户或备注关键词模糊匹配（如“奶茶”“咖啡”“瑞幸”），trim 后最长 50 字符'
        },
        entryType: {
          type: 'string',
          enum: ['normal', 'refund', 'repayment', 'all'],
          description: '默认 normal；按 keyword 查账或查询退款/还款中性记录时传 all'
        },
        limit: { type: 'integer', description: '明细列表返回条数，1 到 20，默认 10（summary 仍统计全量命中）' }
      }
    }
  },
  {
    type: 'function',
    name: 'get_budgets',
    description: '查询指定月份（YYYY-MM）的月度预算设置、已支出、剩余额度、使用率与预警等级（normal/near/over）。',
    parameters: {
      type: 'object',
      properties: {
        month: { type: 'string', description: '目标月份 YYYY-MM，缺省为当前月份' }
      }
    }
  },
  {
    type: 'function',
    name: 'get_recording_progress',
    description: '查询累计记账天数、当前星图成长阶段、距离下一阶段天数及近 7 日记账概况。',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'audit_last_month',
    description:
      '查询指定月份（缺省为上一个完整自然月）的类别级收支异常审计：支出高于历史中位数、收入低于历史中位数及新增收入类别，并返回实际生效阈值。',
    parameters: {
      type: 'object',
      properties: {
        month: { type: 'string', description: '审计月 YYYY-MM，必须早于当前月份；缺省为上一个完整自然月' }
      },
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'create_capture_draft',
    description:
      '当用户明确描述一笔或多笔消费/收入希望记账时，抽取为待核对草稿卡片（不直接入库，用户需前往智能记账确认）。',
    parameters: {
      type: 'object',
      properties: {
        rawText: { type: 'string', description: '用户的记账描述原文' }
      },
      required: ['rawText']
    }
  }
];

function asPlainObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('工具参数必须是 JSON 对象。');
  }
  return value as Record<string, unknown>;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function optionalPositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function handleQueryStats(args: Record<string, unknown>, ctx: AssistantToolContext): unknown {
  const dim = args.dimension;
  if (dim !== 'day' && dim !== 'month' && dim !== 'year' && dim !== 'recent7') {
    throw new Error('dimension 必须是 day / month / year / recent7。');
  }
  const direction = args.direction;
  const parsedDirection: StatsDirection | undefined =
    direction === 'all' || direction === 'expense' || direction === 'income' ? direction : undefined;
  const categoryIds = Array.isArray(args.categoryIds)
    ? args.categoryIds.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)
    : undefined;

  const query: StatsQuery = {
    dimension: dim as StatsDimension,
    date: optionalString(args.date),
    month: optionalString(args.month),
    year: optionalString(args.year),
    direction: parsedDirection,
    breakdownBy: args.breakdownBy === 'category' ? 'category' : undefined,
    ...(categoryIds !== undefined && categoryIds.length > 0 ? { categoryIds } : {})
  };
  const result = buildStats(ctx.db, ctx.userId, query);
  return {
    dimension: result.dimension,
    range: result.range,
    direction: result.direction,
    meta: { isEmpty: result.meta.isEmpty, unit: result.meta.unit },
    summary: {
      expenseCents: result.summary.expenseCents,
      expenseYuan: formatCents(result.summary.expenseCents),
      incomeCents: result.summary.incomeCents,
      incomeYuan: formatCents(result.summary.incomeCents),
      netCents: result.summary.netCents,
      netYuan: formatCents(result.summary.netCents),
      count: result.summary.count,
      topCategory: result.summary.topCategory
        ? {
            ...result.summary.topCategory,
            totalYuan: formatCents(result.summary.topCategory.totalCents)
          }
        : null
    },
    buckets: result.buckets.map((bucket) => ({
      period: bucket.period,
      expenseYuan: formatCents(bucket.expenseCents),
      incomeYuan: formatCents(bucket.incomeCents),
      netYuan: formatCents(bucket.netCents),
      count: bucket.count,
      categories: bucket.categories.map((cat) => ({
        categoryId: cat.categoryId,
        name: cat.name,
        kind: cat.kind,
        totalYuan: formatCents(cat.totalCents),
        count: cat.count,
        ratio: cat.ratio
      }))
    }))
  };
}

function handleListTransactions(args: Record<string, unknown>, ctx: AssistantToolContext): unknown {
  const rawLimit = optionalPositiveInt(args.limit) ?? DEFAULT_TRANSACTION_LIMIT;
  const limit = Math.min(rawLimit, MAX_TRANSACTION_LIMIT);
  const entryType =
    args.entryType === 'normal' ||
    args.entryType === 'refund' ||
    args.entryType === 'repayment' ||
    args.entryType === 'all'
      ? args.entryType
      : undefined;
  const direction =
    args.direction === 'expense' || args.direction === 'income' ? args.direction : undefined;

  const query: TransactionListQuery = {
    from: optionalString(args.from),
    to: optionalString(args.to),
    categoryId: optionalPositiveInt(args.categoryId),
    direction,
    entryType,
    keyword: optionalString(args.keyword),
    limit
  };
  const result = listTransactions(ctx.db, ctx.userId, query);
  return {
    filter: result.filter,
    meta: { isEmpty: result.meta.isEmpty },
    summary: {
      count: result.summary.count,
      expenseCents: result.summary.expenseCents,
      expenseYuan: formatCents(result.summary.expenseCents),
      incomeCents: result.summary.incomeCents,
      incomeYuan: formatCents(result.summary.incomeCents)
    },
    hasMore: result.page.hasMore,
    items: result.items.map((item) => ({
      id: item.id,
      occurredDate: item.occurredDate,
      occurredAt: item.occurredAt,
      direction: item.direction,
      amountCents: item.amountCents,
      amountYuan: formatCents(item.amountCents),
      merchant: item.merchant,
      rawText: item.rawText,
      rawTextTruncated: item.rawTextTruncated,
      categoryName: item.category?.name ?? null,
      entryType: item.entryType
    }))
  };
}

function handleGetBudgets(args: Record<string, unknown>, ctx: AssistantToolContext): unknown {
  const month = optionalString(args.month) ?? ctx.sentAt.slice(0, 7);
  const budgets = listBudgets(ctx.db, ctx.userId, month);
  return {
    month,
    isEmpty: budgets.length === 0,
    budgets: budgets.map((item) => ({
      id: item.id,
      scope: item.scope,
      categoryName: item.category?.name ?? null,
      amountCents: item.amountCents,
      amountYuan: formatCents(item.amountCents),
      spentCents: item.spentCents,
      spentYuan: formatCents(item.spentCents),
      remainingCents: item.remainingCents,
      remainingYuan: formatCents(item.remainingCents),
      usageRatio: item.usageRatio,
      level: item.level
    }))
  };
}

function handleAuditLastMonth(args: Record<string, unknown>, ctx: AssistantToolContext): unknown {
  const month = optionalString(args.month);
  const result = buildMonthlyAudit(
    ctx.db,
    ctx.userId,
    month,
    ctx.auditConfig ?? DEFAULT_AUDIT_CONFIG,
    new Date(ctx.sentAt)
  );
  const yuan = (cents: number): string => formatCents(cents);
  const nullableYuan = (cents: number | null): string | null => (cents === null ? null : formatCents(cents));
  const mapFinding = (finding: (typeof result.expenseAboveMedian)[number]) => ({
    ...finding,
    observedYuan: yuan(finding.observedCents),
    medianYuan: yuan(finding.medianCents),
    deltaYuan: yuan(finding.deltaCents)
  });

  return {
    month: result.month,
    status: result.status,
    baselineMonths: result.baselineMonths,
    availableBaselineMonths: result.availableBaselineMonths,
    thresholds: result.thresholds,
    summary: {
      expense: {
        ...result.summary.expense,
        observedYuan: yuan(result.summary.expense.observedCents),
        medianYuan: nullableYuan(result.summary.expense.medianCents),
        deltaYuan: nullableYuan(result.summary.expense.deltaCents)
      },
      income: {
        ...result.summary.income,
        observedYuan: yuan(result.summary.income.observedCents),
        medianYuan: nullableYuan(result.summary.income.medianCents),
        deltaYuan: nullableYuan(result.summary.income.deltaCents)
      }
    },
    expenseAboveMedian: result.expenseAboveMedian.map(mapFinding),
    incomeBelowMedian: result.incomeBelowMedian.map(mapFinding),
    newIncomeCategories: result.newIncomeCategories.map(mapFinding),
    meta: result.meta
  };
}

async function handleCreateCaptureDraft(
  args: Record<string, unknown>,
  ctx: AssistantToolContext
): Promise<unknown> {
  const rawText = optionalString(args.rawText);
  if (rawText === undefined) {
    return { ok: false, error: 'rawText 不能为空。' };
  }
  const outcome = await ctx.captureExtractor.extractFromText({
    rawText,
    referenceTime: ctx.sentAt
  });
  if (!outcome.ok) {
    return { ok: false, error: outcome.failure.message };
  }
  const remaining = Math.max(0, MAX_COLLECTED_DRAFTS - ctx.collectedDrafts.length);
  const accepted = outcome.drafts.slice(0, remaining);
  ctx.collectedDrafts.push(...accepted);
  return {
    ok: true,
    count: accepted.length,
    drafts: accepted,
    notice:
      accepted.length < outcome.drafts.length
        ? `草稿已达 ${MAX_COLLECTED_DRAFTS} 条上限，其余未收集。`
        : '草稿已生成但尚未入库，请提示用户前往「智能记账」页核对后提交。'
  };
}

/** 执行单个受控 Agent 工具，返回序列化后的 JSON 字符串结果。 */
export async function executeAssistantTool(
  name: string,
  rawArguments: string,
  ctx: AssistantToolContext
): Promise<string> {
  try {
    const parsedArgs = rawArguments.trim() === '' ? {} : asPlainObject(JSON.parse(rawArguments));
    let output: unknown;
    switch (name) {
      case 'get_categories':
        output = { categories: listCategoryItems(ctx.db).filter((category) => category.isActive) };
        break;
      case 'query_stats':
        output = handleQueryStats(parsedArgs, ctx);
        break;
      case 'list_transactions':
        output = handleListTransactions(parsedArgs, ctx);
        break;
      case 'get_budgets':
        output = handleGetBudgets(parsedArgs, ctx);
        break;
      case 'get_recording_progress':
        output = buildRecordingProgress(ctx.db, ctx.userId);
        break;
      case 'audit_last_month':
        output = handleAuditLastMonth(parsedArgs, ctx);
        break;
      case 'create_capture_draft':
        output = await handleCreateCaptureDraft(parsedArgs, ctx);
        break;
      default:
        output = { ok: false, error: `未知工具: ${name}` };
    }
    return JSON.stringify(output);
  } catch (error: unknown) {
    const message =
      error instanceof AppError || error instanceof Error ? error.message : '工具调用失败';
    return JSON.stringify({ ok: false, error: message });
  }
}
