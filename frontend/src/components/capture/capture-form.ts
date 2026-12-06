import type { CaptureDraft, CaptureSnapshot } from '@gduf/capture-flow';
import type { PatchedTransaction, TransactionItem } from '../../types/contract';
import { deviceNowIso, parseDateTime } from '../../utils/datetime';
import { centsToYuanNumber, yuanToCents } from '../../utils/money';

export type CaptureEditableField = 'amount' | 'merchant' | 'direction' | 'occurredAt' | 'rawText';

/** 只返回用户实际编辑的单个字段，避免表单展示精度影响未修改的原始字段。 */
export function parseCaptureEdit(field: CaptureEditableField, input: string | null): {
  patch: Partial<CaptureDraft> | null;
  error: string | null;
} {
  const raw = input?.trim() ?? '';
  if (field === 'rawText') {
    if (!raw) return { patch: null, error: '原始文本/备注不能为空。' };
    return { patch: { rawText: raw }, error: null };
  }
  if (field === 'amount') {
    if (raw && !/^\d+(?:\.\d{1,2})?$/.test(raw)) {
      return { patch: null, error: '金额请填写最多两位小数的元数值，未知时留空。' };
    }
    const cents = yuanToCents(raw);
    if (raw && (cents === null || !Number.isSafeInteger(cents))) {
      return { patch: null, error: '金额超出可处理范围，请核对。' };
    }
    return { patch: { amount: centsToYuanNumber(cents) }, error: null };
  }
  if (field === 'merchant') return { patch: { merchant: raw || null }, error: null };
  if (field === 'direction') {
    if (raw && raw !== 'expense' && raw !== 'income') return { patch: null, error: '请核对收支方向。' };
    return { patch: { direction: raw === 'expense' || raw === 'income' ? raw : null }, error: null };
  }
  const parsed = parseDateTime(raw);
  return parsed.error ? { patch: null, error: parsed.error } : { patch: { occurredAt: parsed.value }, error: null };
}

/** 为缺失发生时间的草稿补齐当前主设备日期时间。 */
export function withDefaultDeviceOccurredAt(drafts: CaptureDraft[]): CaptureDraft[] {
  const fallback = deviceNowIso();
  return drafts.map(d => (d.occurredAt ? d : { ...d, occurredAt: fallback }));
}

/** 生成两条 5 字段完整填满的虚构示例草稿，默认使用当前登录设备合法时间以便直接体验入库。 */
export function createSampleDrafts(base: Date | string = new Date()): CaptureDraft[] {
  const t1 = typeof base === 'string' ? `${base}T09:00:00+08:00` : deviceNowIso(new Date(base.getTime() - 3_600_000));
  const t2 = typeof base === 'string' ? `${base}T11:30:00+08:00` : deviceNowIso(base);
  const c = { direction: 'expense' as const, confidence: 0.95, modality: 'text' as const, sourceRef: null };
  return [
    { ...c, rawText: '虚构示例：星云食堂午饭 24.5 元', amount: 24.5, merchant: '星云食堂', occurredAt: t1 },
    { ...c, rawText: '虚构示例：月光咖啡拿铁 18 元', amount: 18, merchant: '月光咖啡', occurredAt: t2 },
  ];
}

/** 构造已入库记录的快捷编辑账单对象。 */
export function buildConfirmedEditTx(row: CaptureSnapshot['records'][number]): TransactionItem | null {
  if (!row.result?.transactionId) return null;
  const iso = row.result.occurredAt ?? row.record.occurredAt ?? deviceNowIso();
  return {
    id: row.result.transactionId,
    direction: row.result.direction ?? row.record.direction ?? 'expense',
    amountCents: Math.round((row.record.amount ?? 1) * 100),
    merchant: row.record.merchant,
    rawText: row.record.rawText,
    occurredAt: iso,
    occurredDate: iso.slice(0, 10),
    category: row.result.category ? { ...row.result.category, color: '#a5b4fc', icon: 'tag' } : null,
    categoryConfidence: null,
    sourceModality: row.record.modality,
    sourceRef: row.record.sourceRef,
    status: 'confirmed',
    anomalyFlag: false,
  };
}

/** 将已编辑账单的字段合并回快照对应行，供核对台即时刷新展示。 */
export function applyConfirmedEditToSnapshot(
  snapshot: CaptureSnapshot, transactionId: string, updated: PatchedTransaction,
): CaptureSnapshot {
  return {
    ...snapshot,
    records: snapshot.records.map(row => row.result?.transactionId === transactionId ? {
      ...row,
      record: {
        ...row.record, amount: centsToYuanNumber(updated.amountCents), merchant: updated.merchant,
        direction: updated.direction, occurredAt: updated.occurredAt,
      },
      result: row.result
        ? {
            ...row.result,
            direction: updated.direction,
            occurredAt: updated.occurredAt,
            category: updated.category
              ? { ...updated.category, kind: updated.category.kind as 'expense' | 'income' }
              : null
          }
        : row.result,
    } : row),
  };
}

/** 从记录重构标准 8 字段可编辑草稿，用于被退回/拒绝后重新编辑。 */
export function draftFromRecord(record: CaptureDraft): CaptureDraft {
  return {
    amount: record.amount,
    merchant: record.merchant,
    occurredAt: record.occurredAt,
    direction: record.direction,
    confidence: record.confidence,
    rawText: record.rawText,
    modality: record.modality,
    sourceRef: record.sourceRef,
  };
}

/** 仅填部分辅助字段而金额留空走解析后，将用户手工指定字段回填进草稿。 */
export function applyManualCaptureOverrides(
  drafts: CaptureDraft[],
  overrides: { merchant: string | null; direction: CaptureDraft['direction']; occurredAt: string | null },
): CaptureDraft[] {
  return drafts.map(draft => ({
    ...draft,
    merchant: overrides.merchant ?? draft.merchant,
    direction: overrides.direction ?? draft.direction,
    occurredAt: overrides.occurredAt ?? draft.occurredAt,
  }));
}
