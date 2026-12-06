import { captureFeedbackText, type CaptureDraft, type CaptureFeedbackCode, type CaptureResult, type ImportBatch } from '@gduf/capture-flow';
import type { PatchedTransaction, TransactionItem } from '../../types/contract';
import { deviceDateTimeLocal, deviceNowIso, parseDateTime, toDatetimeLocal } from '../../utils/datetime';
import { centsToYuanNumber, yuanToCents } from '../../utils/money';
import { createUuid } from '../../utils/uuid';

export interface InlineDraftItemState {
  recordId: string;
  idempotencyKey: string;
  rawText: string;
  amount: string;
  merchant: string;
  occurredAt: string;
  occurredAtTouched: boolean;
  direction: CaptureDraft['direction'];
  modality: CaptureDraft['modality'];
  sourceRef: string | null;
  saving: boolean;
  error: string | null;
  result: CaptureResult | null;
  voided: boolean;
}

/** 为聊天消息内的每条草稿生成带稳定幂等键的持久化可编辑状态。 */
export function createInlineDraftStates(msgId: string, drafts: readonly CaptureDraft[]): InlineDraftItemState[] {
  return drafts.map((d, idx) => ({
    recordId: `r_chat_${msgId}_${idx}`,
    idempotencyKey: `chat:${msgId}:${idx}`,
    rawText: d.rawText,
    amount: d.amount === null ? '' : String(d.amount),
    merchant: d.merchant ?? '',
    occurredAt: toDatetimeLocal(d.occurredAt) || deviceDateTimeLocal(),
    occurredAtTouched: Boolean(d.occurredAt),
    direction: d.direction,
    modality: d.modality,
    sourceRef: d.sourceRef,
    saving: false,
    error: null,
    result: null,
    voided: false,
  }));
}

/** 将后端/Mock 反馈码映射为用户可读中文原因。 */
export function formatInlineFeedbackError(result: CaptureResult): string {
  const ordered = [...result.feedback].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1));
  for (const fb of ordered) {
    if (Object.hasOwn(captureFeedbackText, fb.code)) {
      return captureFeedbackText[fb.code as CaptureFeedbackCode];
    }
  }
  return '信息仍不完整，请核对金额/方向/时间或前往核对台处理。';
}

/** 校验单条内联草稿并构造稳定幂等键的入站批次。 */
export function buildInlineImportBatch(row: InlineDraftItemState, userId: string): { batch?: ImportBatch; error?: string } {
  const rawAmt = row.amount.trim();
  if (!rawAmt || !/^\d+(?:\.\d{1,2})?$/.test(rawAmt)) return { error: '请填写有效的正数金额（元）。' };
  const cents = yuanToCents(rawAmt);
  if (cents === null || cents <= 0 || !Number.isSafeInteger(cents)) return { error: '金额须大于 0。' };
  if (!row.occurredAtTouched) row.occurredAt = deviceDateTimeLocal();
  const time = parseDateTime(row.occurredAt);
  if (time.error) return { error: time.error };
  if (!row.direction) return { error: '请选择收支方向。' };
  const sentAt = deviceNowIso();
  return {
    batch: {
      version: 1,
      batchId: `b_chat_${createUuid()}`,
      sentAt,
      records: [{
        recordId: row.recordId, userId, direction: row.direction, amount: centsToYuanNumber(cents),
        merchant: row.merchant.trim() || null, occurredAt: time.value ?? sentAt, chatAt: sentAt,
        rawText: row.rawText.trim() || '对话记账', modality: row.modality, sourceRef: row.sourceRef,
        confidence: null, idempotencyKey: row.idempotencyKey,
      }],
    },
  };
}

/** 构造内联卡片已入库账单的快捷编辑对象。 */
export function buildInlineEditTx(row: InlineDraftItemState): TransactionItem | null {
  if (!row.result?.transactionId) return null;
  const iso = row.result.occurredAt ?? parseDateTime(row.occurredAt).value ?? deviceNowIso();
  return {
    id: row.result.transactionId, direction: row.result.direction ?? row.direction ?? 'expense',
    amountCents: yuanToCents(row.amount.trim()) ?? 100, merchant: row.merchant.trim() || null,
    rawText: row.rawText, occurredAt: iso, occurredDate: iso.slice(0, 10),
    category: row.result.category ? { ...row.result.category, color: '#a5b4fc', icon: 'tag' } : null,
    categoryConfidence: null, sourceModality: row.modality, sourceRef: row.sourceRef,
    status: 'confirmed', anomalyFlag: false,
  };
}

/** 将后端编辑弹框的保存结果同步回内联草稿行。 */
export function applyPatchedInlineRow(row: InlineDraftItemState, updated: PatchedTransaction): void {
  row.merchant = updated.merchant ?? '';
  row.amount = String(centsToYuanNumber(updated.amountCents) ?? '');
  row.direction = updated.direction;
  row.occurredAt = toDatetimeLocal(updated.occurredAt);
  row.occurredAtTouched = true;
  if (row.result) {
    row.result = {
      ...row.result,
      direction: updated.direction,
      occurredAt: updated.occurredAt,
      category: updated.category
        ? { ...updated.category, kind: updated.category.kind as 'expense' | 'income' }
        : null
    };
  }
}

/** 仅提取尚未入库且保留当前编辑值的草稿送往智能记账核对台。 */
export function toPendingCaptureDrafts(rows: readonly InlineDraftItemState[]): CaptureDraft[] {
  return rows
    .filter(r => r.result?.status !== 'confirmed' && r.result?.status !== 'duplicate')
    .map(r => {
      const cents = yuanToCents(r.amount.trim());
      const parsedTime = parseDateTime(r.occurredAt);
      return {
        amount: cents !== null && cents > 0 ? centsToYuanNumber(cents) : null,
        merchant: r.merchant.trim() || null,
        occurredAt: parsedTime.error ? null : parsedTime.value,
        direction: r.direction,
        confidence: null,
        rawText: r.rawText.trim() || '对话记账',
        modality: r.modality,
        sourceRef: r.sourceRef,
      };
    });
}
