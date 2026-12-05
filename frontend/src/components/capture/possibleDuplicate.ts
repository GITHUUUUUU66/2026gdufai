import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import type { CaptureDraft, CaptureSnapshot } from '@gduf/capture-flow';
import { listTransactions } from '../../api/index';
import type { TransactionItem } from '../../types/contract';
import { toDatetimeLocal } from '../../utils/datetime';
import { yuanToCents } from '../../utils/money';

function signature(merchant: string | null, cents: number | null, minute: string, direction: CaptureDraft['direction']): string | null {
  const name = merchant?.normalize('NFKC').trim().toLowerCase();
  return name && cents && minute && direction ? JSON.stringify([name, cents, minute, direction]) : null;
}

/** 核对发生日内已入库的账单。匹配用于提交前提示，不改变导入幂等规则。 */
export async function findPossibleDuplicate(drafts: readonly CaptureDraft[], signal: AbortSignal): Promise<TransactionItem | null> {
  const dailySignatures = new Map<string, Set<string>>();
  for (const draft of drafts) {
    const minute = toDatetimeLocal(draft.occurredAt);
    const key = signature(draft.merchant, yuanToCents(draft.amount?.toString()), minute, draft.direction);
    if (!key) continue;
    const day = minute.slice(0, 10);
    const signatures = dailySignatures.get(day) ?? new Set<string>();
    signatures.add(key);
    dailySignatures.set(day, signatures);
  }

  for (const [day, signatures] of dailySignatures) {
    let cursor: string | null = null;
    do {
      if (signal.aborted) return null;
      const page = await listTransactions({ from: day, to: day, entryType: 'all', limit: 100, cursor }, signal);
      const match = page.items.find(item => {
        const key = signature(item.merchant, item.amountCents, toDatetimeLocal(item.occurredAt), item.direction);
        return item.status === 'confirmed' && key !== null && signatures.has(key);
      });
      if (match) return match;
      if (!page.page.hasMore) break;
      if (!page.page.nextCursor || page.page.nextCursor === cursor) throw new Error('账单分页未返回下一页');
      cursor = page.page.nextCursor;
    } while (cursor);
  }
  return null;
}

/** 重发原请求时保留原批次语义；新提交和追问补充在发请求前核对已有账单。 */
export function usePossibleDuplicateReview(snapshot: Readonly<Ref<CaptureSnapshot>>, confirm: () => Promise<void>) {
  const checkingDuplicates = ref(false);
  const duplicateNotice = ref<{ match: TransactionItem | null } | null>(null);
  let duplicateCheck: AbortController | undefined;

  watch(snapshot, () => { duplicateNotice.value = null; });
  onBeforeUnmount(() => duplicateCheck?.abort());

  async function reviewThenConfirm(acceptPossibleDuplicate = false): Promise<void> {
    const draft = snapshot.value;
    if (draft.phase === 'retry' || (acceptPossibleDuplicate && duplicateNotice.value)) {
      duplicateNotice.value = null;
      await confirm();
      return;
    }
    const controller = new AbortController();
    duplicateCheck = controller;
    checkingDuplicates.value = true;
    try {
      const awaiting = draft.records.filter(row => !row.result || row.result.status === 'pending_followup');
      const match = await findPossibleDuplicate(awaiting.map(row => row.record), controller.signal);
      if (controller.signal.aborted || snapshot.value !== draft) return;
      if (match) duplicateNotice.value = { match };
      else await confirm();
    } catch {
      if (!controller.signal.aborted && snapshot.value === draft) duplicateNotice.value = { match: null };
    } finally {
      duplicateCheck = undefined;
      checkingDuplicates.value = false;
    }
  }

  return { checkingDuplicates, duplicateNotice, reviewThenConfirm };
}
