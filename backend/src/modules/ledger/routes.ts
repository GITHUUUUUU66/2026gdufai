import type { FastifyInstance, FastifyRequest } from 'fastify';
import { DEFAULT_AUDIT_CONFIG } from '../../config/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { invalidBatch } from '../../shared/errors.ts';
import { refreshTransactionAnomaly } from '../audit/index.ts';
import {
  collectBudgetRecalcMonths,
  isBudgetEmailEnabled,
  recalcBudgetsForCategory,
  recalcBudgetsForMonthAll
} from '../budget/index.ts';
import {
  findCaptureUploadOwner,
  isCaptureUploadOwnedByUser,
  isControlledSourceRef,
  type ReadCaptureUploadOutcome
} from '../capture/index.ts';
import { processBatch } from './intake.ts';
import { buildRecordingProgress, buildStats, type StatsDirection, type StatsDimension, type StatsOrder } from './stats.ts';
import { buildLiabilityBalance } from './liability-balance.ts';
import { listTransactions, type TransactionListQuery } from './transactions.ts';
import { findConfirmedReceipt, listCategoryItems } from './repository.ts';
import { parseBatch } from './validation.ts';
import {
  patchTransaction,
  voidTransactionById,
  type PatchTransactionInput
} from './transaction-edit.ts';
import {
  createCategory,
  deleteCategory,
  reassignCategory,
  updateCategory,
  type CreateCategoryInput,
  type UpdateCategoryInput
} from './categories.ts';

function invalid(message: string, field?: string): never {
  throw new AppError('INVALID_QUERY_PARAM', 422, message, field === undefined ? {} : { field });
}

/** 类别为全站共享资源：无认证的开放模式或 admin 可写，普通注册用户只读。 */
function requireCategoryAdmin(request: FastifyRequest): void {
  if (request.authUser !== null && request.authUser.role !== 'admin') {
    throw new AppError('FORBIDDEN', 403, '仅管理员可修改类别');
  }
}

function firstValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }
  return undefined;
}

function parseDimension(value: string | undefined): StatsDimension {
  if (value === 'day' || value === 'month' || value === 'year' || value === 'recent7') {
    return value;
  }
  return invalid('dimension 必须是 day / month / year / recent7');
}

function parseDirection(value: string | undefined): StatsDirection {
  if (value === undefined) {
    return 'all';
  }
  if (value === 'all' || value === 'expense' || value === 'income') {
    return value;
  }
  return invalid('direction 必须是 all / expense / income');
}

function parseOrder(value: string | undefined): StatsOrder {
  if (value === undefined) {
    return 'asc';
  }
  if (value === 'asc' || value === 'desc') {
    return value;
  }
  return invalid('order 必须是 asc / desc');
}

const MAX_CATEGORY_IDS = 50;

function parseCategoryIds(value: string | undefined): number[] | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const parts = value.split(',').map((item) => Number(item.trim()));
  if (parts.some((item) => !Number.isInteger(item) || item <= 0)) {
    return invalid('categoryIds 必须是逗号分隔的正整数', 'categoryIds');
  }
  const unique = [...new Set(parts)];
  if (unique.length > MAX_CATEGORY_IDS) {
    return invalid(`categoryIds 去重后最多 ${MAX_CATEGORY_IDS} 个 id`, 'categoryIds');
  }
  return unique;
}

interface LedgerRoutesOptions {
  readUpload(sourceRef: string): Promise<ReadCaptureUploadOutcome>;
}
const receiptMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** 注册 M2 路由，原始小票使用注入的受控读取能力。 */
export async function registerLedgerRoutes(app: FastifyInstance, options: LedgerRoutesOptions): Promise<void> {
  app.post('/api/transactions/import', async (request, reply) => {
    const parsed = parseBatch(request.body);
    if (!parsed.ok) {
      throw invalidBatch(parsed.message, parsed.field);
    }
    // 入站 userId 必须等于当前鉴权会话用户（兼容单用户 DEMO_USER_ID 与多用户 Cookie 会话）。
    const mismatchIndex = parsed.batch.records.findIndex(
      (item) => item.userId !== request.authUserId
    );
    if (mismatchIndex !== -1) {
      throw invalidBatch(
        `records[${mismatchIndex}].userId 必须等于当前登录用户`,
        `records[${mismatchIndex}].userId`
      );
    }
    const unauthorizedSourceIndex = parsed.batch.records.findIndex(
      (item) =>
        item.sourceRef !== null &&
        isControlledSourceRef(item.sourceRef) &&
        !isCaptureUploadOwnedByUser(app.db, item.sourceRef, request.authUserId)
    );
    if (unauthorizedSourceIndex !== -1) {
      throw invalidBatch(
        `records[${unauthorizedSourceIndex}].sourceRef 不属于当前登录用户或未通过受控上传`,
        `records[${unauthorizedSourceIndex}].sourceRef`
      );
    }
    // 所有认证方式统一为幂等键加 userId 前缀，避免 Cookie / Bearer 切换时重复入库。
    const batchForUser = {
      ...parsed.batch,
      records: parsed.batch.records.map((item) => ({
        ...item,
        idempotencyKey: `${request.authUserId}::${item.idempotencyKey}`
      }))
    };
    const result = app.db.transaction(() => {
      const imported = processBatch(app.db, batchForUser);
      // 一条批次可能同时产生普通账单、退款/还款和利息记录；按整月重算全部预算，
      // 避免只按 RecordResult 的类别漏掉中性记录或利息记录触发的告警。
      // 退款/还款跨月匹配原单时，原账单所属月份也必须重算。
      const months = collectBudgetRecalcMonths(app.db, request.authUserId, imported.results);
      const emailEnabled = isBudgetEmailEnabled(app.config, request.authUserId, app.db);
      for (const month of months) {
        recalcBudgetsForMonthAll(app.db, request.authUserId, month, emailEnabled);
      }
      const anomalyConfig = app.config.audit ?? DEFAULT_AUDIT_CONFIG;
      const transactionIds = new Set<string>();
      for (const item of imported.results) {
        if (item.transactionId !== null) {
          transactionIds.add(item.transactionId);
        }
        if (item.matchedTransactionId !== null) {
          transactionIds.add(item.matchedTransactionId);
        }
        if (item.interestTransactionId !== null) {
          transactionIds.add(item.interestTransactionId);
        }
      }
      for (const transactionId of transactionIds) {
        refreshTransactionAnomaly(app.db, request.authUserId, transactionId, anomalyConfig);
      }
      return imported;
    })();
    return reply.status(201).send(result);
  });

  app.get('/api/categories', async (_request, reply) => {
    return reply.send(listCategoryItems(app.db));
  });

  app.get('/api/stats/liability-balance', async (request, reply) => {
    return reply.send(buildLiabilityBalance(app.db, request.authUserId));
  });

  app.get('/api/stats/recording-progress', async (request, reply) => {
    return reply.send(buildRecordingProgress(app.db, request.authUserId));
  });

  app.get('/api/stats', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const breakdownBy = firstValue(query.breakdownBy);
    if (breakdownBy !== undefined && breakdownBy !== 'category') {
      invalid('breakdownBy 目前只支持 category');
    }
    const result = buildStats(app.db, request.authUserId, {
      dimension: parseDimension(firstValue(query.dimension)),
      date: firstValue(query.date),
      month: firstValue(query.month),
      year: firstValue(query.year),
      breakdownBy: breakdownBy === 'category' ? 'category' : undefined,
      direction: parseDirection(firstValue(query.direction)),
      categoryIds: parseCategoryIds(firstValue(query.categoryIds)),
      order: parseOrder(firstValue(query.order))
    });
    return reply.send(result);
  });

  app.get('/api/transactions', async (request, reply) => {
    const query = request.query as Record<string, unknown>;
    const categoryIdText = firstValue(query.categoryId);
    const categoryIds = parseCategoryIds(firstValue(query.categoryIds));
    if (categoryIdText !== undefined && categoryIds !== undefined) {
      invalid('categoryId 与 categoryIds 不能同时使用', 'categoryIds');
    }
    const limitText = firstValue(query.limit);
    const directionText = firstValue(query.direction);
    const entryTypeText = firstValue(query.entryType);

    const listQuery: TransactionListQuery = {
      categoryId: categoryIdText === undefined ? undefined : Number(categoryIdText),
      categoryIds,
      from: firstValue(query.from),
      to: firstValue(query.to),
      direction:
        directionText === undefined
          ? undefined
          : directionText === 'expense' || directionText === 'income'
            ? directionText
            : invalid('direction 必须是 expense / income'),
      limit: limitText === undefined ? undefined : Number(limitText),
      cursor: firstValue(query.cursor),
      entryType:
        entryTypeText === undefined
          ? undefined
          : entryTypeText === 'all' ||
              entryTypeText === 'normal' ||
              entryTypeText === 'refund' ||
              entryTypeText === 'repayment' ||
              entryTypeText === 'loan'
            ? entryTypeText
            : invalid('entryType 必须是 all / normal / refund / repayment / loan'),
      keyword: firstValue(query.keyword)
    };
    if (listQuery.categoryId !== undefined && (!Number.isInteger(listQuery.categoryId) || listQuery.categoryId <= 0)) {
      invalid('categoryId 必须是正整数');
    }
    if (listQuery.limit !== undefined && !Number.isInteger(listQuery.limit)) {
      invalid('limit 必须是整数');
    }
    return reply.send(listTransactions(app.db, request.authUserId, listQuery));
  });

  app.get<{ Params: { id: string } }>('/api/transactions/:id/receipt', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const row = findConfirmedReceipt(app.db, request.params.id, request.authUserId);
    if (!row) throw new AppError('TRANSACTION_NOT_FOUND', 404, '账单不存在', { field: 'id' });
    const uploadOwner = row.sourceRef ? findCaptureUploadOwner(app.db, row.sourceRef) : null;
    if (uploadOwner !== null && uploadOwner !== request.authUserId) {
      throw new AppError('RECEIPT_NOT_FOUND', 404, '原始小票不可用', { field: 'receipt' });
    }
    const image = row.sourceRef ? await options.readUpload(row.sourceRef).catch(() => null) : null;
    if (!image?.ok || image.modality !== 'image' || !receiptMimeTypes.has(image.mimeType)) {
      throw new AppError('RECEIPT_NOT_FOUND', 404, '原始小票不可用', { field: 'receipt' });
    }
    return reply.type(image.mimeType)
      .header('Content-Disposition', 'inline')
      .header('X-Content-Type-Options', 'nosniff')
      .send(image.bytes);
  });

  app.patch('/api/transactions/:id', async (request, reply) => {
    const id = (request.params as { id: string }).id;
    const result = patchTransaction(
      app.db,
      id,
      request.authUserId,
      (request.body ?? {}) as PatchTransactionInput,
      isBudgetEmailEnabled(app.config, request.authUserId, app.db)
    );
    refreshTransactionAnomaly(app.db, request.authUserId, id, app.config.audit ?? DEFAULT_AUDIT_CONFIG);
    return reply.send(result);
  });

  app.post('/api/transactions/:id/void', async (request, reply) => {
    const id = (request.params as { id: string }).id;
    const emailEnabled = isBudgetEmailEnabled(app.config, request.authUserId, app.db);
    const result = voidTransactionById(app.db, id, request.authUserId, emailEnabled);
    refreshTransactionAnomaly(app.db, request.authUserId, id, app.config.audit ?? DEFAULT_AUDIT_CONFIG);
    return reply.send(result);
  });

  app.post('/api/categories', async (request, reply) => {
    requireCategoryAdmin(request);
    const item = createCategory(app.db, (request.body ?? {}) as CreateCategoryInput);
    return reply.status(201).send(item);
  });

  app.patch('/api/categories/:id', async (request, reply) => {
    requireCategoryAdmin(request);
    const id = parseId((request.params as { id?: string }).id);
    const item = updateCategory(app.db, id, (request.body ?? {}) as UpdateCategoryInput);
    return reply.send(item);
  });

  app.delete('/api/categories/:id', async (request, reply) => {
    requireCategoryAdmin(request);
    const id = parseId((request.params as { id?: string }).id);
    deleteCategory(app.db, id);
    return reply.status(204).send();
  });

  app.post('/api/categories/:id/reassign', async (request, reply) => {
    requireCategoryAdmin(request);
    const id = parseId((request.params as { id?: string }).id);
    const target = (request.body as { targetCategoryId?: unknown } | null)?.targetCategoryId;
    if (!Number.isInteger(target) || (target as number) <= 0) {
      invalid('targetCategoryId 必须是正整数');
    }
    const result = app.db.transaction(() => {
      const moved = reassignCategory(app.db, id, target as number, request.authUserId);
      const emailEnabled = isBudgetEmailEnabled(app.config, request.authUserId, app.db);
      recalcBudgetsForCategory(app.db, request.authUserId, target as number, emailEnabled);
      return moved;
    })();
    return reply.send(result);
  });
}

function parseId(value: string | undefined): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    invalid('id 必须是正整数');
  }
  return id;
}
